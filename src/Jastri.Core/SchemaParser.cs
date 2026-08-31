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
        "pattern", "format", "x-widget", "x-hidden", "x-row-label", "oneOf", "const",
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

        List<FieldSchema> branches = [];
        string? tagKey = ParseBranches(node, branches);

        // every branch is an object, so a row the editor can tell apart is one whatever it says
        if (tagKey is not null)
            kind = FieldKind.Object;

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

        // Picking a branch by trial matches two as often as none, and a valid file that reads as
        // broken is worse than one the editor declines to shape.
        if (node.ContainsKey("oneOf") && tagKey is null)
            unknownKeywords.Add("oneOf");
        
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
            Branches = branches,
            TagKey = tagKey,
            TagValue = ReadString(node, "const"),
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
    
    // Reads the branches of a oneOf and returns the key they tell each other apart by, or null
    // when the editor cannot find one. A refused oneOf leaves the branch list empty.
    private static string? ParseBranches(JsonObject node, List<FieldSchema> branches)
    {
        if (node["oneOf"] is not JsonArray oneOf || oneOf.Count == 0)
            return null;

        foreach (JsonNode? entry in oneOf)
        {
            if (entry is not JsonObject branchNode)
                return null;
            branches.Add(ParseNode(branchNode, key: "", required: false));
        }

        string? tagKey = FindTagKey(branches);
        if (tagKey is null)
            branches.Clear();
        return tagKey;
    }

    // The first key every branch pins to a constant string of its own.
    private static string? FindTagKey(List<FieldSchema> branches)
    {
        foreach (FieldSchema candidate in branches[0].Children)
        {
            if (candidate.TagValue is null)
                continue;
            if (PinsApart(branches, candidate.Key))
                return candidate.Key;
        }
        return null;
    }

    // True when every branch pins this key to a constant string, and no two pin it to the same one.
    private static bool PinsApart(List<FieldSchema> branches, string key)
    {
        HashSet<string> seen = new(StringComparer.Ordinal);
        foreach (FieldSchema branch in branches)
        {
            string? pinned = null;
            foreach (FieldSchema child in branch.Children)
            {
                if (child.Key == key)
                {
                    pinned = child.TagValue;
                    break;
                }
            }

            if (pinned is null || !seen.Add(pinned))
                return false;
        }
        return true;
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