using System.Text.Json.Nodes;

namespace Jastri.Core;

/// <summary>
/// Resolves RFC 6901 JSON Pointers against a JsonNode tree.
/// </summary>
/// <remarks>
/// See: https://datatracker.ietf.org/doc/html/rfc6901
/// </remarks>
internal static class JsonPointer
{
    /// <summary>
    /// Splits a pointer into unescaped segments.
    /// </summary>
    public static string[] Parse(string pointer)
    {
        if (pointer.Length == 0)
            return [];
        if (pointer[0] != '/')
            throw new ArgumentException($"Pointer must start with '/': {pointer}");

        string[] segments = pointer[1..].Split('/');
        for (int index = 0; index < segments.Length; index++)
        {
            // ~1 before ~0, so "~01" decodes to "~1" and not "/". See RFC 6901 section 4.
            // https://datatracker.ietf.org/doc/html/rfc6901#section-4
            segments[index] = segments[index].Replace("~1", "/").Replace("~0", "~");
        }
        return segments;
    }
    
    /// <summary>
    /// Returns the node at the pointer, or null when the path does not exist.
    /// </summary>
    public static JsonNode? Resolve(JsonNode root, string pointer)
    {
        JsonNode? current = root;
        foreach (string segment in Parse(pointer))
        {
            switch (current)
            {
                case JsonObject jsonObject:
                {
                    if (!jsonObject.TryGetPropertyValue(segment, out current))
                        return null;
                    break;
                }
                case JsonArray jsonArray:
                {
                    if (!TryParseIndex(segment, out int itemIndex) || itemIndex >= jsonArray.Count)
                        return null;
                    current = jsonArray[itemIndex];
                    break;
                }
                default:
                    return null;
            }
        }

        return current;
    }
    
    /// <summary>
    /// Parses an array index per RFC 6901. Rejects "-", signs, and leading zeros.
    /// </summary>
    private static bool TryParseIndex(string segment, out int index)
    {
        index = 0;
        if (segment.Length == 0)
            return false;
        if (segment.Length > 1 && segment[0] == '0')
            return false;
        foreach (char c in segment)
        {
            if (c < '0' || c > '9')
                return false;
        }

        return int.TryParse(segment, out index);
    }
}