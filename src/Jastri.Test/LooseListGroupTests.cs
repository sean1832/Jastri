using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

/// <summary>
/// A group made as a row of a loose list, and the fields made inside it. Rearranging one field
/// must leave the group and the other field where they are.
/// </summary>
public class LooseListGroupTests
{
    private const string EmptySchemaJson = """
        { "type": "object", "properties": { } }
        """;

    private static ListFieldViewModel List(DocumentViewModel form, string pointer)
    {
        foreach (FieldViewModel field in form.Fields)
        {
            if (field.Pointer == pointer && field is ListFieldViewModel list)
                return list;
        }
        throw new InvalidOperationException("No list at " + pointer);
    }

    private static string[] KeysOf(Document document, string pointer)
    {
        JsonPointer.TryResolve(document.Root, pointer, out JsonNode? node);
        if (node is not JsonObject holder)
            return [];

        List<string> keys = [];
        foreach (KeyValuePair<string, JsonNode?> property in holder)
        {
            keys.Add(property.Key);
        }
        return keys.ToArray();
    }

    [Fact]
    public void ShowTemplate_OnAListBuiltByHand_StaysOff()
    {
        // the shape is only what the one row happens to hold, so the row stays on screen
        Document document = Document.Parse("{ }", EmptySchemaJson);
        using var form = new DocumentViewModel(document) { IsDesignMode = true };

        Assert.True(form.AddKey("", "list"));
        ListFieldViewModel list = List(form, "/list");
        list.AddItem(FieldKind.Object);
        Assert.True(form.AddKey("/list/0", "text"));

        Assert.False(List(form, "/list").HasRowTemplate);
        Assert.True(List(form, "/list").ShowRows);
    }

    [Fact]
    public void HasRowTemplate_DoesNotTurnOnWhileAFieldIsAdded()
    {
        // the list is drawn one way before the edit and has to be drawn the same way after,
        // or the group the field went into leaves the screen mid edit
        Document document = Document.Parse("{ }", EmptySchemaJson);
        using var form = new DocumentViewModel(document) { IsDesignMode = true };

        Assert.True(form.AddKey("", "list"));
        List(form, "/list").AddItem(FieldKind.Object);
        Assert.False(List(form, "/list").HasRowTemplate);

        Assert.True(form.AddFieldAt("text", "/list/0", DropEdge.Into));

        Assert.False(List(form, "/list").HasRowTemplate);
    }

    [Fact]
    public void ShowTemplate_OnAListTheFileShapes_StaysOn()
    {
        // the file carries the shape, so every row is held to it and the shape is shown once
        Document document = Document.Parse(ShapedDataJson, ShapedSchemaJson);
        using var form = new DocumentViewModel(document) { IsDesignMode = true };

        Assert.True(List(form, "/blocks").HasRowTemplate);
        Assert.True(List(form, "/blocks").ShowTemplate);
    }

    private const string ShapedSchemaJson = """
        {
          "type": "object",
          "properties": {
            "blocks": {
              "type": "array",
              "items": { "type": "object", "properties": { "a": { "type": "string" } } }
            }
          }
        }
        """;

    private const string ShapedDataJson = """
        { "blocks": [ { "a": "one" } ] }
        """;

    [Fact]
    public void MoveFieldTo_InsideAGroupRow_LeavesTheGroupStanding()
    {
        Document document = Document.Parse("{ }", EmptySchemaJson);
        using var form = new DocumentViewModel(document) { IsDesignMode = true };

        Assert.True(form.AddKey("", "list"));
        List(form, "/list").AddItem(FieldKind.Object);
        Assert.True(form.AddKey("/list/0", "text"));
        Assert.True(form.AddKey("/list/0", "number"));

        string[] keys = KeysOf(document, "/list/0");
        Assert.Equal(2, keys.Length);

        string second = JsonPointer.Child("/list/0", keys[1]);
        string first = JsonPointer.Child("/list/0", keys[0]);
        form.MoveFieldTo(second, first, DropEdge.Above);

        // the row is still a group, and it still holds both fields, in the new order
        JsonPointer.TryResolve(document.Root, "/list/0", out JsonNode? row);
        Assert.IsType<JsonObject>(row);
        Assert.Equal([keys[1], keys[0]], KeysOf(document, "/list/0"));

        JsonPointer.TryResolve(document.Root, "/list", out JsonNode? list);
        Assert.Single(Assert.IsType<JsonArray>(list));
    }
}
