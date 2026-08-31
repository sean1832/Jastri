using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

/// <summary>
/// A new untitled document, which carries no schema at all. Every shape edit here is read back
/// from the data, so the paths a declared schema takes are not the paths these edits take.
/// </summary>
public class UntitledDocumentTests
{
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

    // list, a group row inside it, then two fields inside that group
    private static DocumentViewModel BuildListOfGroup(out Document document)
    {
        document = Document.Parse("{}");
        var form = new DocumentViewModel(document) { IsDesignMode = true };

        Assert.True(form.AddFieldAt("list", "", DropEdge.Into));
        List(form, "/list").AddItem(FieldKind.Object);
        Assert.True(form.AddFieldAt("text", "/list/0", DropEdge.Into));
        Assert.True(form.AddFieldAt("number", "/list/0", DropEdge.Into));
        return form;
    }

    [Fact]
    public void MoveFieldTo_InsideAGroupRow_LeavesTheGroupStanding()
    {
        using DocumentViewModel form = BuildListOfGroup(out Document document);

        string[] keys = KeysOf(document, "/list/0");
        Assert.Equal(2, keys.Length);

        form.MoveFieldTo(
            JsonPointer.Child("/list/0", keys[1]),
            JsonPointer.Child("/list/0", keys[0]),
            DropEdge.Above);

        JsonPointer.TryResolve(document.Root, "/list", out JsonNode? list);
        Assert.Single(Assert.IsType<JsonArray>(list));

        JsonPointer.TryResolve(document.Root, "/list/0", out JsonNode? row);
        Assert.IsType<JsonObject>(row);
        Assert.Equal([keys[1], keys[0]], KeysOf(document, "/list/0"));
    }

    [Fact]
    public void MoveFieldTo_InsideAGroupRow_DoesNotMakeTheFileCarryASchema()
    {
        // writing the schema here flips the list to its row template, which takes the group row
        // off the screen in the middle of the drag
        using DocumentViewModel form = BuildListOfGroup(out Document document);

        string[] keys = KeysOf(document, "/list/0");
        Assert.True(form.MoveFieldTo(
            JsonPointer.Child("/list/0", keys[1]),
            JsonPointer.Child("/list/0", keys[0]),
            DropEdge.Above));

        Assert.False(document.IsSchemaCarried);
        Assert.False(List(form, "/list").HasRowTemplate);
        Assert.True(List(form, "/list").ShowRows);
    }

    [Fact]
    public void MoveFieldTo_InsideAGroupRow_RedrawsTheFieldsInTheNewOrder()
    {
        // the form draws an inferred shape in the order the object holds its keys, so a reorder
        // has to reach the fields on screen and not wait for the next edit
        using DocumentViewModel form = BuildListOfGroup(out Document document);

        string[] keys = KeysOf(document, "/list/0");
        Assert.True(form.MoveFieldTo(
            JsonPointer.Child("/list/0", keys[1]),
            JsonPointer.Child("/list/0", keys[0]),
            DropEdge.Above));

        IReadOnlyList<FieldViewModel> drawn = List(form, "/list").Children[0].Children;
        Assert.Equal(JsonPointer.Child("/list/0", keys[1]), drawn[0].Pointer);
        Assert.Equal(JsonPointer.Child("/list/0", keys[0]), drawn[1].Pointer);
    }

    [Fact]
    public void MoveFieldAt_InsideAGroupRow_DoesNotMakeTheFileCarryASchema()
    {
        using DocumentViewModel form = BuildListOfGroup(out Document document);

        string[] keys = KeysOf(document, "/list/0");
        Assert.True(form.MoveFieldAt(JsonPointer.Child("/list/0", keys[1]), -1));

        Assert.False(document.IsSchemaCarried);
        Assert.False(List(form, "/list").HasRowTemplate);
    }

    [Fact]
    public void RemoveFieldAt_InsideAGroupRow_DoesNotMakeTheFileCarryASchema()
    {
        using DocumentViewModel form = BuildListOfGroup(out Document document);

        string[] keys = KeysOf(document, "/list/0");
        Assert.True(form.RemoveFieldAt(JsonPointer.Child("/list/0", keys[1])));

        Assert.False(document.IsSchemaCarried);
        Assert.False(List(form, "/list").HasRowTemplate);
    }

    [Fact]
    public void AnUntitledDocument_StillCarriesNoSchemaAfterBuildingAList()
    {
        using DocumentViewModel form = BuildListOfGroup(out Document document);

        Assert.False(document.IsSchemaCarried);
    }

    [Fact]
    public void HasRowTemplate_StaysOffWhileTheListIsBuilt()
    {
        using DocumentViewModel form = BuildListOfGroup(out Document _);

        Assert.False(List(form, "/list").HasRowTemplate);
        Assert.True(List(form, "/list").ShowRows);
    }
}
