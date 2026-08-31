using System.Text.Json.Nodes;

namespace Jastri.Core;

/// <summary>
/// The kind of value a field holds.
/// </summary>
public enum FieldKind
{
    /// <summary>Represents a field that holds textual string data.</summary>
    String,
    /// <summary>Represents a field that holds whole-number numeric data.</summary>
    Integer,
    /// <summary>Represents a field that holds a numeric value, including fractional values.</summary>
    Number,
    /// <summary>Represents a field that holds a true or false value.</summary>
    Boolean,
    /// <summary>Represents a field that contains a structured object with named child fields.</summary>
    Object,
    /// <summary>Represents a field that contains an ordered collection of values.</summary>
    Array,
}

/// <summary>
/// Single field of the parsed schema tree.
/// </summary>
public sealed class FieldSchema
{
    /// <summary>The property key, or "" for the root and for array items.</summary>
    public string Key { get; internal init; } = "";

    /// <summary>The kind of value the field holds.</summary>
    public FieldKind Kind { get; internal init; }

    /// <summary>The display name, from title, or the key when title is missing.</summary>
    public string Label { get; internal init; } = "";

    /// <summary>The help text shown near the field, or null.</summary>
    public string? Description { get; internal init; }

    /// <summary>The default value, or null.</summary>
    public JsonNode? Default { get; internal init; }

    /// <summary>True when the parent schema lists this key as required.</summary>
    public bool Required { get; internal init; }

    /// <summary>The child fields of an object, in schema order. Empty for other kinds.</summary>
    public IReadOnlyList<FieldSchema> Children { get; internal init; } = [];

    /// <summary>The element schema of an array. Null for other kinds.</summary>
    public FieldSchema? Items { get; internal init; }

    /// <summary>The branch shapes of a tagged row, in schema order. Empty when the row is not tagged.</summary>
    /// <remarks>A tagged list picks the branch of a row by reading its tag key.</remarks>
    public IReadOnlyList<FieldSchema> Branches { get; internal init; } = [];

    /// <summary>The key every branch pins to a constant, or null when the row is not tagged.</summary>
    public string? TagKey { get; internal init; }

    /// <summary>The constant this field is pinned to, or null when it is pinned to none.</summary>
    /// <remarks>A branch of a tagged row pins its tag key, which is how the row is told apart.</remarks>
    public string? TagValue { get; internal init; }

    /// <summary>
    /// Finds the branch shape a tagged row takes.
    /// </summary>
    /// <param name="row">The row value the tag is read from.</param>
    /// <returns>The branch, or null when the row is not tagged or its tag names no branch.</returns>
    public FieldSchema? FindBranch(JsonNode? row)
    {
        if (TagKey is null || row is not JsonObject entries)
            return null;
        if (entries[TagKey] is not JsonValue tag || !tag.TryGetValue(out string? name))
            return null;

        foreach (FieldSchema branch in Branches)
        {
            foreach (FieldSchema child in branch.Children)
            {
                if (child.Key == TagKey && child.TagValue == name)
                    return branch;
            }
        }
        return null;
    }

    /// <summary>The x-row-label key, which names each row of this list, or null.</summary>
    /// <remarks>Written on the list node. A row shape from a hand written schema may carry its own,
    /// so each branch of a tagged list can name a different key.</remarks>
    public string? RowLabelKey { get; internal init; }

    /// <summary>The allowed values of a string enum. Empty when the field is not an enum.</summary>
    public IReadOnlyList<string> EnumValues { get; internal init; } = [];

    /// <summary>The smallest allowed number, or null.</summary>
    public double? Minimum { get; internal init; }

    /// <summary>The largest allowed number, or null.</summary>
    public double? Maximum { get; internal init; }

    /// <summary>The required step of a number, or null.</summary>
    public double? MultipleOf { get; internal init; }

    /// <summary>The shortest allowed string length, or null.</summary>
    public int? MinLength { get; internal init; }

    /// <summary>The longest allowed string length, or null.</summary>
    public int? MaxLength { get; internal init; }

    /// <summary>The regular expression a string must match, or null.</summary>
    public string? Pattern { get; internal init; }

    /// <summary>The format hint, such as date-time, or null.</summary>
    public string? Format { get; internal init; }

    /// <summary>The x-widget override, such as colour, or null.</summary>
    public string? Widget { get; internal init; }
    
    /// <summary>True when the field is a visual rule in the form and holds no data value.</summary>
    public bool IsSeparator { get; internal init; }

    /// <summary>True when the form does not show the field. The data and the rules are untouched.</summary>
    public bool Hidden { get; internal init; }

    /// <summary>Schema keywords on this field that the app does not support. For the warning banner.</summary>
    public IReadOnlyList<string> UnknownKeywords { get; internal init; } = [];
}