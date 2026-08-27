using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Test;

public class JsonPointerTests
{
    // --- Parse ---

    [Fact]
    public void Parse_EmptyPointer_ReturnsNoSegments()
    {
        string[] segments = JsonPointer.Parse("");
        Assert.Empty(segments);
    }

    [Fact]
    public void Parse_SimplePath_SplitsOnSlash()
    {
        string[] segments = JsonPointer.Parse("/items/0/title");
        Assert.Equal(new[] { "items", "0", "title" }, segments);
    }

    [Fact]
    public void Parse_MissingLeadingSlash_Throws()
    {
        Assert.Throws<ArgumentException>(() => JsonPointer.Parse("items/0"));
    }

    [Fact]
    public void Parse_SlashOnly_ReturnsOneEmptySegment()
    {
        // "/" points at the key "" per RFC 6901.
        string[] segments = JsonPointer.Parse("/");
        Assert.Equal(new[] { "" }, segments);
    }

    [Theory]
    [InlineData("/~0", "~")]
    [InlineData("/~1", "/")]
    [InlineData("/~01", "~1")] // the RFC 6901 trap: must not decode to "/"
    [InlineData("/a~1b", "a/b")]
    [InlineData("/m~0n", "m~n")]
    public void Parse_EscapedSegment_Unescapes(string pointer, string expected)
    {
        string[] segments = JsonPointer.Parse(pointer);
        Assert.Single(segments);
        Assert.Equal(expected, segments[0]);
    }

    // --- Resolve ---

    private static JsonNode SampleDocument()
    {
        return JsonNode.Parse("""
            {
              "site": { "title": "Hello", "": "empty-key" },
              "items": [ { "title": "First" }, { "title": "Second" } ],
              "a/b": 1,
              "m~n": 2
            }
            """)!;
    }

    [Fact]
    public void Resolve_EmptyPointer_ReturnsRoot()
    {
        JsonNode root = SampleDocument();
        Assert.Same(root, JsonPointer.Resolve(root, ""));
    }

    [Fact]
    public void Resolve_ObjectKey_ReturnsValue()
    {
        JsonNode root = SampleDocument();
        JsonNode? node = JsonPointer.Resolve(root, "/site/title");
        Assert.Equal("Hello", node?.GetValue<string>());
    }

    [Fact]
    public void Resolve_ArrayIndex_ReturnsElement()
    {
        JsonNode root = SampleDocument();
        JsonNode? node = JsonPointer.Resolve(root, "/items/1/title");
        Assert.Equal("Second", node?.GetValue<string>());
    }

    [Fact]
    public void Resolve_EmptyKeySegment_ReturnsValue()
    {
        JsonNode root = SampleDocument();
        JsonNode? node = JsonPointer.Resolve(root, "/site/");
        Assert.Equal("empty-key", node?.GetValue<string>());
    }

    [Fact]
    public void Resolve_EscapedSlashInKey_ReturnsValue()
    {
        JsonNode root = SampleDocument();
        JsonNode? node = JsonPointer.Resolve(root, "/a~1b");
        Assert.Equal(1, node?.GetValue<int>());
    }

    [Fact]
    public void Resolve_EscapedTildeInKey_ReturnsValue()
    {
        JsonNode root = SampleDocument();
        JsonNode? node = JsonPointer.Resolve(root, "/m~0n");
        Assert.Equal(2, node?.GetValue<int>());
    }

    [Fact]
    public void TryResolve_JsonNullValue_ReturnsTrueWithNullNode()
    {
        // "found holding JSON null" and "not found" must be distinguishable.
        JsonNode root = JsonNode.Parse("""{ "nothing": null }""")!;
        bool found = JsonPointer.TryResolve(root, "/nothing", out JsonNode? node);
        Assert.True(found);
        Assert.Null(node);
    }

    [Fact]
    public void TryResolve_MissingPath_ReturnsFalse()
    {
        JsonNode root = SampleDocument();
        Assert.False(JsonPointer.TryResolve(root, "/missing", out _));
    }

    [Theory]
    [InlineData("/missing")]        // key not present
    [InlineData("/items/5")]        // index out of range
    [InlineData("/items/-1")]       // negative index
    [InlineData("/items/-")]        // "-" means end of array; nothing to read
    [InlineData("/items/01")]       // leading zero is not a valid index per RFC 6901
    [InlineData("/items/title")]    // key used on an array
    [InlineData("/site/title/x")]   // path continues through a scalar
    public void Resolve_BadPath_ReturnsNull(string pointer)
    {
        JsonNode root = SampleDocument();
        Assert.Null(JsonPointer.Resolve(root, pointer));
    }
}
