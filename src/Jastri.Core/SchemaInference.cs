using System.Text.Json.Nodes;

namespace Jastri.Core;

/// <summary>
/// Infers a JSON Schema-like structure from JSON data.
/// </summary>
/// <remarks>
/// Object properties are inferred recursively in their original order. Array schemas are inferred
/// from the first element when present. Scalar values are mapped to boolean, integer, number, or
/// string types; null values default to a string type.
/// </remarks>
internal static class SchemaInference
{
    /// <summary>
    /// Infers a JSON Schema-like structure from the specified JSON data.
    /// </summary>
    /// <param name="data">The JSON node from which to infer a schema. A <see langword="null"/> value is inferred as a string type.</param>
    /// <returns>
    /// A JSON node describing the inferred schema. Objects include recursively inferred properties,
    /// arrays include an item schema based on their first element when available, and scalar values
    /// map to boolean, integer, number, or string types.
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
                if (jsonArray.Count > 0)
                    schema["items"] = Infer(jsonArray[0]);
                return schema;
            case JsonValue jsonValue:
                return new JsonObject { ["type"] = InferScalarType(jsonValue) };
            default:
                // JSON null tells nothing. A text box is the least wrong widget.
                return new JsonObject { ["type"] = "string" };
        }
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