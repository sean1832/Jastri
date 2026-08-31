using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Jastri.Core;

/// <summary>
/// One broken rule: where, and what to tell the editor.
/// </summary>
public readonly record struct ValidationError(string Pointer, string Message);

internal sealed class Validator
{
    // A schema pattern comes from the schema author, and a careless one can backtrack for a very long time.
    // See https://learn.microsoft.com/dotnet/standard/base-types/backtracking-in-regular-expressions
    private static readonly TimeSpan PatternTimeout = TimeSpan.FromMilliseconds(100);

    /// <summary>
    /// Validates the specified JSON data against a field schema.
    /// </summary>
    /// <param name="data">The JSON value to validate.</param>
    /// <param name="schema">The schema that defines the validation rules.</param>
    /// <param name="pointer">The JSON Pointer identifying the location of the value being validated.</param>
    /// <returns>
    /// A list of validation errors found while validating the data. The list is empty when the data satisfies the schema.
    /// </returns>
    public static List<ValidationError> Validate(JsonNode? data, FieldSchema schema, string pointer)
    {
        List<ValidationError> errors = [];
        ValidateNode(data, schema, pointer, errors);
        return errors;
    }

    /// <summary>
    /// Finds the schema node addressed by the specified JSON Pointer.
    /// </summary>
    /// <param name="root">The root schema node from which to begin traversal.</param>
    /// <param name="dataRoot">The root data node, read to pick the branch of a tagged row.</param>
    /// <param name="pointer">The JSON Pointer identifying the schema node to locate.</param>
    /// <returns>
    /// The schema node at the specified pointer, or <see langword="null"/> if the pointer does not correspond
    /// to a node in the schema tree.
    /// </returns>
    public static FieldSchema? FindSchema(FieldSchema root, JsonNode? dataRoot, string pointer)
    {
        FieldSchema? current = root;
        JsonNode? data = dataRoot;

        foreach (string segment in JsonPointer.Parse(pointer))
        {
            data = Step(data, segment);
            if (current.Kind == FieldKind.Object)
            {
                FieldSchema? match = null;
                foreach (FieldSchema child in current.Children)
                {
                    if (child.Key == segment)
                    {
                        match = child;
                        break;
                    }
                }

                current = match;
            }
            else if (current.Kind == FieldKind.Array)
            {
                current = current.Items;   // every index shares the element schema

                // a tagged row takes the branch its tag names, so the walk reads the row
                if (current?.TagKey is not null)
                    current = current.FindBranch(data) ?? current;
            }
            else
            {
                current = null;
            }   
            if (current == null)
                return null;
        }
        return current;
    }

    // The value one segment down, or null when the data does not go that way.
    private static JsonNode? Step(JsonNode? data, string segment)
    {
        if (data is JsonObject entries)
            return entries[segment];
        if (data is not JsonArray rows)
            return null;
        if (!int.TryParse(segment, NumberStyles.Integer, CultureInfo.InvariantCulture, out int index))
            return null;
        if (index < 0 || index >= rows.Count)
            return null;
        return rows[index];
    }

    private static void ValidateNode(JsonNode? data, FieldSchema schema, string pointer, List<ValidationError> errors)
    {
        if (data is null)
            return;   // v1 decision: JSON null passes every kind

        switch (schema.Kind)
        {
            case FieldKind.String:
                ValidateString(data, schema, pointer, errors);
                break;
            case FieldKind.Integer:
                ValidateNumber(data, schema, pointer, errors, mustBeWhole: true);
                break;
            case FieldKind.Number:
                ValidateNumber(data, schema, pointer, errors, mustBeWhole: false);
                break;
            case FieldKind.Boolean:
            {
                if (data is not JsonValue value || !value.TryGetValue(out bool _))
                    errors.Add(new ValidationError(pointer, "Must be on or off"));
                break;
            }
            case FieldKind.Object:
                ValidateObject(data, schema, pointer, errors);
                break;
            case FieldKind.Array:
                ValidateArray(data, schema, pointer, errors);
                break;
            default:
                throw new InvalidOperationException($"Unknown field kind: {schema.Kind}");
        }
    }

    // ----------------VALIDATION----------------
    
    
    private static void ValidateString(JsonNode data, FieldSchema schema, string pointer, List<ValidationError> errors)
    {
        if (data is not JsonValue value || !value.TryGetValue(out string? text))
        {
            errors.Add(new ValidationError(pointer, "Must be text"));
            return;
        }
        if (schema.MinLength is { } minLength && text.Length < minLength)
            errors.Add(new ValidationError(pointer, $"Must be at least {minLength} characters"));
        if (schema.MaxLength is { } maxLength && text.Length > maxLength)
            errors.Add(new ValidationError(pointer, $"Must be at most {maxLength} characters"));
        if (schema.EnumValues.Count > 0 && !schema.EnumValues.Contains(text, StringComparer.Ordinal))
            errors.Add(new ValidationError(pointer, $"Must be one of: {string.Join(", ", schema.EnumValues)}"));
        if (schema.Pattern is { } pattern)
        {
            try
            {
                if (!Regex.IsMatch(text, pattern, RegexOptions.None, PatternTimeout))
                    errors.Add(new ValidationError(pointer, "Does not match the required pattern"));
            }
            catch (RegexParseException)
            {
                // A broken pattern is the author's problem, not the data's. Skip it.
            }
            catch (RegexMatchTimeoutException)
            {
                // A pattern too slow to run is also the author's problem. Skip it.
            }
        }
    }
    
    private static void ValidateNumber(JsonNode data, FieldSchema schema, string pointer, List<ValidationError> errors, bool mustBeWhole)
    {
        if (!TryReadNumber(data, out double number))
        {
            errors.Add(new ValidationError(pointer, mustBeWhole ? "Must be a whole number" : "Must be a number"));
            return;
        }
        if (mustBeWhole && Math.Abs(number - Math.Floor(number)) > 1e-6)
            errors.Add(new ValidationError(pointer, "Must be a whole number"));
        if (schema.Minimum is { } minimum && number < minimum)
            errors.Add(new ValidationError(pointer, $"Must be {minimum} or more"));
        if (schema.Maximum is { } maximum && number > maximum)
            errors.Add(new ValidationError(pointer, $"Must be {maximum} or less"));
        if (schema.MultipleOf is { } step && Math.Abs(Math.IEEERemainder(number, step)) > 1e-9)
            errors.Add(new ValidationError(pointer, $"Must be a multiple of {step}"));
    }
    
    private static void ValidateObject(JsonNode data, FieldSchema schema, string pointer, List<ValidationError> errors)
    {
        if (data is not JsonObject jsonObject)
        {
            errors.Add(new ValidationError(pointer, "Must be a group of fields"));
            return;
        }
        foreach (FieldSchema child in schema.Children)
        {
            if (child.IsSeparator)
                continue; // separator is visual only, can never be wrong
            
            string childPointer = pointer + "/" + JsonPointer.Escape(child.Key);
            if (!jsonObject.TryGetPropertyValue(child.Key, out JsonNode? childData))
            {
                if (child.Required)
                    errors.Add(new ValidationError(childPointer, "This field is required"));
                continue;
            }
            if (child.Required && IsBlank(childData))
            {
                errors.Add(new ValidationError(childPointer, "This field is required"));
                continue;
            }
            ValidateNode(childData, child, childPointer, errors);
        }
        // Data keys the schema does not know are kept and ignored, per the architecture.
    }
    private static void ValidateArray(JsonNode data, FieldSchema schema, string pointer, List<ValidationError> errors)
    {
        if (data is not JsonArray jsonArray)
        {
            errors.Add(new ValidationError(pointer, "Must be a list"));
            return;
        }
        if (schema.Items is null)
            return;

        for (int index = 0; index < jsonArray.Count; index++)
        {
            string rowPointer = $"{pointer}/{index}";
            if (schema.Items.TagKey is null)
            {
                ValidateNode(jsonArray[index], schema.Items, rowPointer, errors);
                continue;
            }

            // a tagged row answers to the branch its tag names, and a tag naming none is wrong
            FieldSchema? branch = schema.Items.FindBranch(jsonArray[index]);
            if (branch is null)
            {
                errors.Add(new ValidationError(rowPointer, "Must be one of the kinds this list allows"));
                continue;
            }
            ValidateNode(jsonArray[index], branch, rowPointer, errors);
        }
    }
    
    /// <summary>
    /// Tells whether a value reads the same as a key nobody wrote.
    /// </summary>
    /// <param name="data">The value at the field, or null for a JSON null.</param>
    /// <remarks>An empty object is not blank, because its own required children report themselves.</remarks>
    public static bool IsBlank(JsonNode? data)
    {
        if (data is null)
            return true;
        if (data is JsonArray array)
            return array.Count == 0;
        if (data is JsonValue value && value.TryGetValue(out string? text))
            return text.Length == 0;
        return false;
    }

    // A JsonValue answers TryGetValue only for the CLR type behind it, so an int or a decimal
    // refuses a double. The JSON text is the one form every backing agrees on.
    private static bool TryReadNumber(JsonNode data, out double number)
    {
        number = 0;
        if (data is not JsonValue value || value.GetValueKind() != JsonValueKind.Number)
            return false;
        if (value.TryGetValue(out number))
            return true;
        return double.TryParse(value.ToJsonString(), NumberStyles.Float, CultureInfo.InvariantCulture, out number);
    }
}