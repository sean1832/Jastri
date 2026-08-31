using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;

namespace Jastri.Test;

/// <summary>
/// The row template of a list of groups. Design mode shows it in place of the rows, so every
/// key edit a field on the page takes has to work there too.
/// </summary>
public class BlockListDesignTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "blocks": {
              "type": "array",
              "items": {
                "type": "object",
                "properties": {
                  "a": { "type": "string" },
                  "b": { "type": "string" }
                }
              }
            }
          }
        }
        """;

    private const string DataJson = """
        { "blocks": [ { "a": "one", "b": "two" } ] }
        """;

    private static DocumentViewModel Blocks(out Document document)
    {
        document = Document.Parse(DataJson, SchemaJson);
        return new DocumentViewModel(document) { IsDesignMode = true };
    }

    private static string Keys(Document document, string pointer)
    {
        JsonPointer.TryResolve(document.SchemaRoot, pointer, out JsonNode? node);
        if (node is not JsonObject properties)
            return "";
        return string.Join(",", properties.Select(pair => pair.Key));
    }

    private const string RowProperties = "/properties/blocks/items/properties";

    [Fact]
    public void MoveFieldTo_InsideTheRowTemplate_ReordersTheShape()
    {
        using DocumentViewModel form = Blocks(out Document document);

        Assert.Equal("a,b", Keys(document, RowProperties));
        Assert.True(form.MoveFieldTo("/blocks/0/a", "/blocks/0/b", DropEdge.Below));
        Assert.Equal("b,a", Keys(document, RowProperties));
    }

    [Fact]
    public void DropRefusal_InsideTheRowTemplate_AllowsTheMove()
    {
        using DocumentViewModel form = Blocks(out Document _);

        Assert.Null(form.DropRefusal("/blocks/0/a", "/blocks/0/b", DropEdge.Below));
    }

    [Fact]
    public void CanDragField_InsideTheRowTemplate_IsAllowed()
    {
        using DocumentViewModel form = Blocks(out Document _);

        Assert.True(form.CanDragField("/blocks/0/a"));
    }

    [Fact]
    public void AddRefusal_IntoTheRowTemplate_AllowsTheDrop()
    {
        using DocumentViewModel form = Blocks(out Document _);

        Assert.Null(form.AddRefusal("/blocks/0", DropEdge.Into));
    }

    [Fact]
    public void AddFieldAt_IntoTheRowTemplate_LandsInTheShape()
    {
        using DocumentViewModel form = Blocks(out Document document);

        Assert.True(form.AddFieldAt("text", "/blocks/0", DropEdge.Into));

        string[] keys = Keys(document, RowProperties).Split(',');
        Assert.Equal(3, keys.Length);
        Assert.Equal("a", keys[0]);
        Assert.Equal("b", keys[1]);
    }

    [Fact]
    public void AddFieldAt_BesideARowTemplateField_LandsInTheShape()
    {
        using DocumentViewModel form = Blocks(out Document document);

        Assert.True(form.AddFieldAt("text", "/blocks/0/a", DropEdge.Above));
        Assert.NotEqual("a,b", Keys(document, RowProperties));
    }

    [Fact]
    public void AddKey_OnTheRowTemplate_LandsInTheShape()
    {
        using DocumentViewModel form = Blocks(out Document document);

        Assert.True(form.AddKey("/blocks/0", "text"));
        Assert.NotEqual("a,b", Keys(document, RowProperties));
    }

    [Fact]
    public void RemoveFieldAt_InsideTheRowTemplate_LeavesTheShape()
    {
        using DocumentViewModel form = Blocks(out Document document);

        Assert.True(form.RemoveFieldAt("/blocks/0/a"));
        Assert.Equal("b", Keys(document, RowProperties));
    }
}
