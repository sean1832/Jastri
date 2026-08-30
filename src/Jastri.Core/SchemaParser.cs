using System.Text.Json.Nodes;

namespace Jastri.Core;

/// <summary>
/// Parses JSON Schema nodes into <see cref="FieldSchema"/> instances, including nested object properties and array item schemas.
/// </summary>
internal static class SchemaParser
{
    private const string SeparatorWidget = "separator";
    
    private static readonly HashSet<string> KnownKeywords = new(StringComparer.Ordinal)
    {
        "type", "title", "description", "default", "required", "properties", "items",
        "enum", "minimum", "maximum", "multipleOf", "minLength", "maxLength",
        "pattern", "format", "x-widget", "x-hidden", "x-row-label",
    };

    /// <summary>
    /// Parses a JSON Schema node into a <see cref="FieldSchema"/> tree.
    /// </summary>
    /// <param name="schemaRoot">The root JSON node of the schema to parse.</param>
    /// <returns>A field schema representing the parsed root node and its nested fields.</returns>
    public static FieldSchema Parse(JsonNode schemaRoot) => ParseNode(schemaRoot as JsonObject, key: "", required: false);
    
    private static FieldSchema ParseNode(JsonObject? node, string key, bool required)
    {
        if (node is null)
            return new FieldSchema { Key = key, Kind = FieldKind.String, Label = key, Required = required };

        FieldKind kind = ParseKind(node);

        List<FieldSchema> children = [];
        if (kind == FieldKind.Object && node["properties"] is JsonObject properties)
        {
            HashSet<string> requiredKeys = ParseRequired(node);
            foreach (KeyValuePair<string, JsonNode?> property in properties)
                children.Add(ParseNode(property.Value as JsonObject, property.Key, requiredKeys.Contains(property.Key)));
        }

        FieldSchema? items = null;
        if (kind == FieldKind.Array && node["items"] is JsonObject itemsNode)
            items = ParseNode(itemsNode, key: "", required: false);

        List<string> enumValues = [];
        if (node["enum"] is JsonArray enumArray)
        {
            foreach (JsonNode? entry in enumArray)
            {
                if (entry is JsonValue value && value.TryGetValue(out string? text))
                    enumValues.Add(text);
            }
        }

        List<string> unknownKeywords = [];
        foreach (KeyValuePair<string, JsonNode?> member in node)
        {
            if (!KnownKeywords.Contains(member.Key))
                unknownKeywords.Add(member.Key);
        }
        
        string? widget = ReadString(node, "x-widget");
        return new FieldSchema
        {
            Key = key,
            Kind = kind,
            Label = ReadString(node, "title") ?? key,
            Description = ReadString(node, "description"),
            Default = node["default"]?.DeepClone(),
            Required = required,
            Children = children,
            Items = items,
            RowLabelKey = ReadString(node, "x-row-label"),
            EnumValues = enumValues,
            Minimum = ReadDouble(node, "minimum"),
            Maximum = ReadDouble(node, "maximum"),
            MultipleOf = ReadDouble(node, "multipleOf"),
            MinLength = ReadInt(node, "minLength"),
            MaxLength = ReadInt(node, "maxLength"),
            Pattern = ReadString(node, "pattern"),
            Format = ReadString(node, "format"),
            Widget = widget,
            IsSeparator = widget == SeparatorWidget,
            Hidden = ReadBool(node, "x-hidden"),
            UnknownKeywords = unknownKeywords,
        };
    }
    
    private static FieldKind ParseKind(JsonObject node)
    {
        switch (ReadString(node, "type"))
        {
            case "string": return FieldKind.String;
            case "integer": return FieldKind.Integer;
            case "number": return FieldKind.Number;
            case "boolean": return FieldKind.Boolean;
            case "object": return FieldKind.Object;
            case "array": return FieldKind.Array;
        }
        // No usable type. Guess from structure.
        if (node.ContainsKey("properties"))
            return FieldKind.Object;
        if (node.ContainsKey("items"))
            return FieldKind.Array;
        return FieldKind.String;
    }
    
    private static HashSet<string> ParseRequired(JsonObject node)
    {
        HashSet<string> keys = new(StringComparer.Ordinal);
        if (node["required"] is JsonArray requiredArray)
        {
            foreach (JsonNode? entry in requiredArray)
            {
                if (entry is JsonValue value && value.TryGetValue(out string? text))
                    keys.Add(text);
            }
        }
        return keys;
    }
    
    private static string? ReadString(JsonObject node, string key)
    {
        if (node[key] is JsonValue value && value.TryGetValue(out string? text))
            return text;
        return null;
    }

    private static double? ReadDouble(JsonObject node, string key)
    {
        if (node[key] is not JsonValue value)
            return null;
        if (value.TryGetValue(out double number))
            return number;
        if (value.TryGetValue(out long whole))
            return whole;
        return null;
    }

    private static int? ReadInt(JsonObject node, string key)
    {
        if (node[key] is not JsonValue value)
            return null;
        if (value.TryGetValue(out int number))
            return number;
        if (value.TryGetValue(out long whole))
            return (int)whole;
        return null;
    }
    
    private static bool ReadBool(JsonObject node, string key)
    {
        if (node[key] is JsonValue value && value.TryGetValue(out bool flag))
            return flag;
        return false;
    }
}