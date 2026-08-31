using System.Text.Json.Nodes;

namespace Jastri.Core;

/// <summary>
/// Infers a JSON Schema-like structure from JSON data.
/// </summary>
/// <remarks>
/// Object properties are inferred recursively in their original order. An array carries an item
/// schema only when its elements agree on one, and is left loose otherwise. Scalar values are
/// mapped to boolean, integer, number, or string types; null values default to a string type.
/// </remarks>
internal static class SchemaInference
{
    /// <summary>
    /// Infers a JSON Schema-like structure from the specified JSON data.
    /// </summary>
    /// <param name="data">The JSON node from which to infer a schema. A <see langword="null"/> value is inferred as a string type.</param>
    /// <returns>
    /// A JSON node describing the inferred schema. Objects include recursively inferred properties,
    /// arrays include an item schema when their elements agree on one, and scalar values map to
    /// boolean, integer, number, or string types.
    /// </returns>
    public static JsonNode Infer(JsonNode? data)
    {
        switch (data)
        {
            case JsonObject jsonObject:
                var properties = new JsonObject();
                foreach (KeyValuePair<string, JsonNode?> property in jsonObject)
                {
                    // recursively infer each JSON element
                    properties[property.Key] = Infer(property.Value);
                }
                return new JsonObject { ["type"] = "object", ["properties"] = properties };
            case JsonArray jsonArray:
                var schema = new JsonObject { ["type"] = "array" };
                JsonNode? items = InferItems(jsonArray);
                if (items is not null)
                    schema["items"] = items;
                return schema;
            case JsonValue jsonValue:
                return new JsonObject { ["type"] = InferScalarType(jsonValue) };
            default:
                // JSON null tells nothing. A text box is the least wrong widget.
                return new JsonObject { ["type"] = "string" };
        }
    }

    // A mixed array has no one shape, so it carries no item schema and every row is read from its
    // own value. Reading the shape off the first element alone drew every later row wrong.
    private static JsonNode? InferItems(JsonArray rows)
    {
        if (rows.Count == 0)
            return null;

        for (int index = 1; index < rows.Count; index++)
        {
            if (!SameShape(rows[0], rows[index]))
                return null;
        }
        return Infer(rows[0]);
    }

    // Two values share a shape when one schema draws both without a gap.
    private static bool SameShape(JsonNode? left, JsonNode? right)
    {
        if (left is JsonObject leftObject)
            return right is JsonObject rightObject && SameObject(leftObject, rightObject);
        if (left is JsonArray leftArray)
            return right is JsonArray rightArray && SameArray(leftArray, rightArray);
        if (right is JsonObject or JsonArray)
            return false;
        return ScalarType(left) == ScalarType(right);
    }

    // Key order is not shape. The form draws every row in the order of the first, so two rows
    // holding the same keys agree whatever order they were written in.
    private static bool SameObject(JsonObject left, JsonObject right)
    {
        if (left.Count != right.Count)
            return false;

        foreach (KeyValuePair<string, JsonNode?> property in left)
        {
            if (!right.TryGetPropertyValue(property.Key, out JsonNode? other))
                return false;
            if (!SameShape(property.Value, other))
                return false;
        }
        return true;
    }

    // Length is not shape, so only the rows are compared. An array holding nothing disagrees with
    // nothing. An array mixed inside itself is left loose by its own pass, and both sides then
    // read their rows from their own values.
    private static bool SameArray(JsonArray left, JsonArray right)
    {
        if (left.Count == 0 || right.Count == 0)
            return true;
        return SameShape(left[0], right[0]);
    }

    // Infer draws JSON null as text, so null agrees with text.
    private static string ScalarType(JsonNode? node)
    {
        if (node is JsonValue value)
            return InferScalarType(value);
        return "string";
    }

    private static string InferScalarType(JsonValue value)
    {
        if (value.TryGetValue(out bool _))
            return "boolean";
        if (value.TryGetValue(out int _))
            return "integer";
        if (value.TryGetValue(out long _))
            return "integer";
        if (value.TryGetValue(out double _))
            return "number";
        return "string";
    }
}