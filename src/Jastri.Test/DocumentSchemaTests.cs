using Jastri.Core;

namespace Jastri.Test;

public sealed class DocumentSchemaTests : IDisposable
{
    private readonly string _directory;

    public DocumentSchemaTests()
    {
        _directory = Path.Combine(Path.GetTempPath(), "JastriTests-" + Path.GetRandomFileName());
        Directory.CreateDirectory(_directory);
    }

    public void Dispose()
    {
        Directory.Delete(_directory, recursive: true);
    }

    private string WriteFile(string name, string content)
    {
        string path = Path.Combine(_directory, name);
        File.WriteAllText(path, content);
        return path;
    }

    [Fact]
    public void Parse_WithSchemaJson_UsesIt()
    {
        Document document = Document.Parse(
            """{ "title": "Hello" }""",
            """
            {
              "type": "object",
              "properties": { "title": { "type": "string", "title": "Site title" } }
            }
            """);
        Assert.Equal("Site title", document.Schema.Children[0].Label);
    }

    [Fact]
    public void Parse_WithoutSchema_InfersFromData()
    {
        Document document = Document.Parse("""{ "title": "Hello", "count": 3 }""");
        Assert.Equal(FieldKind.Object, document.Schema.Kind);
        Assert.Equal(FieldKind.String, document.Schema.Children[0].Kind);
        Assert.Equal(FieldKind.Integer, document.Schema.Children[1].Kind);
    }

    [Fact]
    public void Open_LoadsSidecarSchema()
    {
        // content.json pairs with content.schema.json in the same folder.
        string path = WriteFile("content.json", """{ "title": "Hello" }""");
        WriteFile("content.schema.json", """
            {
              "type": "object",
              "properties": { "title": { "type": "string", "title": "From sidecar" } }
            }
            """);
        Document document = Document.Open(path);
        Assert.Equal("From sidecar", document.Schema.Children[0].Label);
    }

    [Fact]
    public void Open_WithoutSidecar_Infers()
    {
        string path = WriteFile("content.json", """{ "count": 3 }""");
        Document document = Document.Open(path);
        Assert.Equal(FieldKind.Integer, document.Schema.Children[0].Kind);
        Assert.Equal("count", document.Schema.Children[0].Label);
    }

    [Fact]
    public void Schema_IsCached()
    {
        Document document = Document.Parse("""{ "a": 1 }""");
        Assert.Same(document.Schema, document.Schema);
    }
}
