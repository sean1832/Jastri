using Jastri.Core;
using Jastri.Desktop.ViewModels;

namespace Jastri.Test;

/// <summary>
/// What the palette writes. A drag from the palette and a click on the Add key control are the
/// same edit, so they have to leave the same file behind.
/// </summary>
public class PaletteWriteTests
{
    private const string DataJson = """
        { "title": "Hello", "site": { "name": "Home" } }
        """;

    private static DocumentViewModel Read(out Document document)
    {
        document = Document.Parse(DataJson);
        return new DocumentViewModel(document) { IsDesignMode = true };
    }

    [Fact]
    public void AddFieldAt_OnADocumentThatCarriesNoSchema_LeavesTheSchemaRead()
    {
        using DocumentViewModel form = Read(out Document document);

        Assert.False(document.IsSchemaCarried);
        Assert.True(form.AddFieldAt("text", "/site", DropEdge.Into));

        // the file still says nothing about its shape, so the next open reads it the same way
        Assert.False(document.IsSchemaCarried);
    }

    [Fact]
    public void AddFieldAt_AndAddKey_LeaveTheSameFile()
    {
        using DocumentViewModel dragged = Read(out Document byDrag);
        using DocumentViewModel clicked = Read(out Document byClick);

        Assert.True(dragged.AddFieldAt("text", "/site", DropEdge.Into));
        Assert.True(clicked.AddKey("/site", "text"));

        Assert.Equal(byClick.Root.ToJsonString(), byDrag.Root.ToJsonString());
        Assert.Equal(byClick.IsSchemaCarried, byDrag.IsSchemaCarried);
    }

    [Fact]
    public void AddFieldAt_BesideAField_PlacesTheKeyThere()
    {
        using DocumentViewModel form = Read(out Document document);

        Assert.True(form.AddFieldAt("text", "/title", DropEdge.Above));

        string json = document.Root.ToJsonString();
        Assert.StartsWith("{\"text\"", json);
    }

    [Fact]
    public void AddFieldAt_OnADocumentThatCarriesASchema_StillWritesIt()
    {
        Document document = Document.Parse(DataJson, """
            {
              "type": "object",
              "properties": {
                "title": { "type": "string" },
                "site": { "type": "object", "properties": { "name": { "type": "string" } } }
              }
            }
            """);
        using var form = new DocumentViewModel(document) { IsDesignMode = true };

        Assert.True(form.AddFieldAt("text", "/site", DropEdge.Into));
        Assert.True(JsonPointer.TryResolve(
            document.SchemaRoot, "/properties/site/properties/text", out _));
    }
}
