using System.Globalization;
using System.Text.Json.Nodes;

namespace Jastri.Core;

/// <summary>
/// Resolves RFC 6901 JSON Pointers against a JsonNode tree.
/// </summary>
/// <remarks>
/// See: https://datatracker.ietf.org/doc/html/rfc6901
/// </remarks>
public static class JsonPointer
{
    /// <summary>
    /// Returns the node at the pointer, or null when the path does not exist.
    /// </summary>
    public static JsonNode? Resolve(JsonNode root, string pointer)
    {
        TryResolve(root, pointer, out JsonNode? result);
        return result;
    }

    /// <summary>
    /// Attempts to resolve an RFC 6901 JSON Pointer against the specified JSON node tree.
    /// </summary>
    /// <param name="root">The root node from which to resolve the pointer.</param>
    /// <param name="pointer">The JSON Pointer to resolve.</param>
    /// <param name="result">When this method returns <see langword="true"/>, contains the resolved node, which may be <see langword="null"/> for a JSON null value; otherwise, <see langword="null"/>.</param>
    /// <returns><see langword="true"/> if the pointer resolves successfully; otherwise, <see langword="false"/>.</returns>
    public static bool TryResolve(JsonNode root, string pointer, out JsonNode? result)
    {
        result = null;
        JsonNode? current = root;
        foreach (string segment in Parse(pointer))
        {
            switch (current)
            {
                case JsonObject jsonObject:
                {
                    if (!jsonObject.TryGetPropertyValue(segment, out current))
                        return false;
                    break;
                }
                case JsonArray jsonArray:
                {
                    if (!TryParseIndex(segment, out int itemIndex) || itemIndex >= jsonArray.Count)
                        return false;
                    current = jsonArray[itemIndex];
                    break;
                }
                default:
                    return false;
            }
        }
        result = current;
        return true;
    }
    
    /// <summary>
    /// Escapes a JSON Pointer segment according to RFC 6901.
    /// </summary>
    /// <param name="segment">The unescaped segment to encode.</param>
    /// <returns>The segment with tilde and slash characters escaped for use in a JSON Pointer.</returns>
    public static string Escape(string segment)
    {
        return segment.Replace("~", "~0").Replace("/", "~1");
    }
    
    /// <summary>
    /// Builds the pointer of a child key. Pass an empty parent for a root key.
    /// </summary>
    /// <param name="parentPointer">The pointer of the containing object.</param>
    /// <param name="key">The unescaped property name.</param>
    public static string Child(string parentPointer, string key)
    {
        return parentPointer + "/" + Escape(key);
    }
    
    /// <summary>
    /// Builds the pointer of the containing object. A root key gives an empty pointer.
    /// </summary>
    /// <param name="pointer">The pointer to walk up from.</param>
    public static string Parent(string pointer)
    {
        int lastSlash = pointer.LastIndexOf('/');
        if (lastSlash <= 0)
            return "";
        return pointer[..lastSlash];
    }

    /// <summary>
    /// The last unescaped segment of a pointer, which for a field is its key.
    /// </summary>
    /// <param name="pointer">The pointer to read. An empty pointer gives an empty string.</param>
    public static string LastSegment(string pointer)
    {
        string[] segments = Parse(pointer);
        if (segments.Length == 0)
            return "";
        return segments[^1];
    }

    /// <summary>
    /// Splits a pointer into unescaped segments. An empty pointer gives an empty array.
    /// </summary>
    /// <param name="pointer">The JSON Pointer to split.</param>
    /// <exception cref="ArgumentException">Thrown when the pointer does not start with a slash.</exception>
    public static string[] Parse(string pointer)
    {
        if (pointer.Length == 0)
            return [];
        if (pointer[0] != '/')
            throw new ArgumentException($"Pointer must start with '/': {pointer}", nameof(pointer));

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
    /// Replaces the JSON value at the specified pointer. The target must already exist.
    /// </summary>
    /// <param name="root">The root node of the JSON tree to modify.</param>
    /// <param name="pointer">The RFC 6901 JSON Pointer identifying an existing object property or array element.</param>
    /// <param name="value">The value to assign at the specified pointer. This value may be <see langword="null"/>.</param>
    /// <exception cref="ArgumentException">
    /// Thrown when the pointer targets the root, does not resolve to an existing value, has no resolvable parent,
    /// or has a parent that is not a JSON object or array.
    /// </exception>
    internal static void Write(JsonNode root, string pointer, JsonNode? value)
    {
        string[] segments = Parse(pointer);
        if (segments.Length == 0)
            throw new ArgumentException("Cannot write to the root.", nameof(pointer));

        string parentPointer = pointer[..pointer.LastIndexOf('/')];
        if (!TryResolve(root, parentPointer, out JsonNode? parent))
            throw new ArgumentException($"No parent at pointer: {pointer}", nameof(pointer));

        string lastSegment = segments[^1];
        switch (parent)
        {
            case JsonObject jsonObject:
            {
                if (!jsonObject.ContainsKey(lastSegment))
                    throw new ArgumentException($"No value at pointer: {pointer}", nameof(pointer));
                jsonObject[lastSegment] = value;
                break;
            }
            case JsonArray jsonArray:
            {
                if (!TryParseIndex(lastSegment, out int itemIndex) || itemIndex >= jsonArray.Count)
                    throw new ArgumentException($"No element at pointer: {pointer}", nameof(pointer));
                jsonArray[itemIndex] = value;
                break;
            }
            default:
                throw new ArgumentException($"Parent is not a container at pointer: {pointer}", nameof(pointer));
        }
    }
    
    /// <summary>
    /// Parses an array index per RFC 6901. Rejects "-", signs, and leading zeros.
    /// </summary>
    internal static bool TryParseIndex(string segment, out int index)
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

        return int.TryParse(segment, CultureInfo.InvariantCulture, out index);
    }
}