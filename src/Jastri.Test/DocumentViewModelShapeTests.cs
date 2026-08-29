using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;

namespace Jastri.Test;

public class DocumentViewModelShapeTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "title": { "type": "string" },
            "count": { "type": "integer" },
            "site": {
              "type": "object",
              "properties": {
                "name": { "type": "string" }
              }
            },
            "servers": {
              "type": "array",
              "items": {
                "type": "object",
                "properties": {
                  "host": { "type": "string" }
                }
              }
            }
          }
        }
        """;

    private const string DataJson = """
        {
          "title": "Hello",
          "count": 3,
          "site": { "name": "Home" },
          "servers": [ { "host": "web-01" }, { "host": "web-02" } ]
        }
        """;

    private static DocumentViewModel Design(out Document document)
    {
        document = Document.Parse(DataJson, SchemaJson);
        return new DocumentViewModel(document) { IsDesignMode = true };
    }

    private static string[] Keys(Document document, string pointer)
    {
        JsonNode? node = JsonPointer.Resolve(document.Root, pointer);
        var keys = new List<string>();
        foreach (KeyValuePair<string, JsonNode?> property in (JsonObject)node!)
        {
            keys.Add(property.Key);
        }
        return keys.ToArray();
    }

    [Fact]
    public void AddField_ATextButton_WritesTheSchemaAndTheData()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.AddField("text"));

        Assert.NotNull(JsonPointer.Resolve(document.SchemaRoot, "/properties/text"));
        Assert.NotNull(JsonPointer.Resolve(document.Root, "/text"));
    }

    [Fact]
    public void AddField_ATextButton_PutsTheFieldOnTheForm()
    {
        using DocumentViewModel form = Design(out Document _);

        form.AddField("text");

        Assert.Contains(form.Fields, field => field.Pointer == "/text");
    }

    [Fact]
    public void AddField_EditMode_WritesNothing()
    {
        using DocumentViewModel form = Design(out Document document);
        form.IsDesignMode = false;

        Assert.False(form.AddField("text"));

        Assert.Null(JsonPointer.Resolve(document.SchemaRoot, "/properties/text"));
        Assert.Null(JsonPointer.Resolve(document.Root, "/text"));
    }

    [Fact]
    public void AddField_AnUnknownButton_WritesNothing()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.False(form.AddField("nosuchthing"));

        Assert.False(document.IsDirty);
    }

    [Fact]
    public void AddField_TheSameButtonTwice_TakesAFreeKey()
    {
        using DocumentViewModel form = Design(out Document document);

        form.AddField("text");
        form.AddField("text");

        Assert.NotNull(JsonPointer.Resolve(document.Root, "/text"));
        Assert.NotNull(JsonPointer.Resolve(document.Root, "/text2"));
    }

    [Fact]
    public void AddField_ATextButton_UndoesAsOneStep()
    {
        using DocumentViewModel form = Design(out Document document);

        form.AddField("text");
        document.Undo();

        Assert.Null(JsonPointer.Resolve(document.SchemaRoot, "/properties/text"));
        Assert.Null(JsonPointer.Resolve(document.Root, "/text"));
    }

    [Fact]
    public void AddField_AGroupButton_WritesAnEmptyObject()
    {
        using DocumentViewModel form = Design(out Document document);

        form.AddField("group");

        Assert.IsType<JsonObject>(JsonPointer.Resolve(document.Root, "/group"));
    }

    [Fact]
    public void AddField_InsideABlockListRow_WritesTheKeyIntoEveryRow()
    {
        using DocumentViewModel form = Design(out Document document);
        form.ZoomTo("/servers/0");

        Assert.True(form.AddField("text"));

        Assert.NotNull(JsonPointer.Resolve(document.SchemaRoot, "/properties/servers/items/properties/text"));
        Assert.NotNull(JsonPointer.Resolve(document.Root, "/servers/0/text"));
        Assert.NotNull(JsonPointer.Resolve(document.Root, "/servers/1/text"));
    }

    [Fact]
    public void AddField_APickedFieldInABlockListRow_WritesTheKeyIntoEveryRow()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/servers/0/host");

        Assert.True(form.AddField("text"));

        Assert.NotNull(JsonPointer.Resolve(document.SchemaRoot, "/properties/servers/items/properties/text"));
        Assert.NotNull(JsonPointer.Resolve(document.Root, "/servers/0/text"));
        Assert.NotNull(JsonPointer.Resolve(document.Root, "/servers/1/text"));
        Assert.Null(JsonPointer.Resolve(document.Root, "/text"));
    }

    [Fact]
    public void AddField_APickedBlockList_WritesTheKeyIntoTheRowTemplate()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/servers");

        Assert.True(form.AddField("text"));

        Assert.NotNull(JsonPointer.Resolve(document.SchemaRoot, "/properties/servers/items/properties/text"));
        Assert.NotNull(JsonPointer.Resolve(document.Root, "/servers/0/text"));
        Assert.NotNull(JsonPointer.Resolve(document.Root, "/servers/1/text"));
    }

    [Fact]
    public void AddField_APickedGroup_WritesTheKeyInsideIt()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/site");

        Assert.True(form.AddField("text"));

        Assert.NotNull(JsonPointer.Resolve(document.Root, "/site/text"));
        Assert.Null(JsonPointer.Resolve(document.Root, "/text"));
    }

    [Fact]
    public void AddField_APickedFieldInAGroup_WritesTheKeyBesideIt()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/site/name");

        Assert.True(form.AddField("text"));

        Assert.NotNull(JsonPointer.Resolve(document.Root, "/site/text"));
    }

    [Fact]
    public void AddField_ANewBlockList_TakesFieldsIntoItsEmptyTemplate()
    {
        using DocumentViewModel form = Design(out Document document);
        form.AddField("blockList");
        form.SelectField("/blockList");

        Assert.True(form.AddField("text"));

        Assert.NotNull(JsonPointer.Resolve(document.SchemaRoot, "/properties/blockList/items/properties/text"));
    }

    [Fact]
    public void RemoveField_APickedField_DropsTheSchemaAndTheData()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/count");

        Assert.True(form.RemoveField());

        Assert.Null(JsonPointer.Resolve(document.SchemaRoot, "/properties/count"));
        Assert.Null(JsonPointer.Resolve(document.Root, "/count"));
        Assert.False(form.HasSettings);
    }

    [Fact]
    public void RemoveField_AFieldInsideAGroup_LeavesTheGroup()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/site/name");

        form.RemoveField();

        Assert.Null(JsonPointer.Resolve(document.Root, "/site/name"));
        Assert.NotNull(JsonPointer.Resolve(document.Root, "/site"));
    }

    [Fact]
    public void RemoveField_InsideABlockListRow_DropsTheKeyFromEveryRow()
    {
        using DocumentViewModel form = Design(out Document document);
        form.ZoomTo("/servers/0");
        form.SelectField("/servers/0/host");

        Assert.True(form.RemoveField());

        Assert.Null(JsonPointer.Resolve(document.Root, "/servers/0/host"));
        Assert.Null(JsonPointer.Resolve(document.Root, "/servers/1/host"));
    }

    [Fact]
    public void RemoveField_EditMode_KeepsTheField()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/count");
        form.IsDesignMode = false;

        Assert.False(form.RemoveField());

        Assert.NotNull(JsonPointer.Resolve(document.Root, "/count"));
    }

    [Fact]
    public void RemoveField_NoPickedField_DoesNothing()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.False(form.RemoveField());

        Assert.False(document.IsDirty);
    }

    [Fact]
    public void MoveFieldDown_ASchemaKey_MovesTheDataKeyWithIt()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/title");

        Assert.True(form.MoveFieldDown());

        Assert.Equal(["count", "title", "site", "servers"], Keys(document, ""));
        Assert.Equal("/count", form.Fields[0].Pointer);
    }

    [Fact]
    public void MoveFieldUp_TheFirstField_DoesNothing()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/title");

        Assert.False(form.MoveFieldUp());

        Assert.False(document.IsDirty);
    }

    [Fact]
    public void MoveFieldUp_ASchemaKey_MovesTheDataKeyWithIt()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/count");

        Assert.True(form.MoveFieldUp());

        Assert.Equal(["count", "title", "site", "servers"], Keys(document, ""));
    }

    [Fact]
    public void MoveFieldDown_EditMode_KeepsTheOrder()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/title");
        form.IsDesignMode = false;

        Assert.False(form.MoveFieldDown());

        Assert.Equal(["title", "count", "site", "servers"], Keys(document, ""));
    }

    [Fact]
    public void RenameField_APickedField_WritesTheSchemaAndTheData()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/title");

        Assert.True(form.RenameField("heading"));

        Assert.NotNull(JsonPointer.Resolve(document.SchemaRoot, "/properties/heading"));
        Assert.Null(JsonPointer.Resolve(document.SchemaRoot, "/properties/title"));
        Assert.Equal("Hello", JsonPointer.Resolve(document.Root, "/heading")!.GetValue<string>());
    }

    [Fact]
    public void RenameField_APickedField_KeepsTheSlot()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/title");

        form.RenameField("heading");

        Assert.Equal(["heading", "count", "site", "servers"], Keys(document, ""));
    }

    [Fact]
    public void RenameField_TheLastField_KeepsTheSlot()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/servers");

        form.RenameField("hosts");

        Assert.Equal(["title", "count", "site", "hosts"], Keys(document, ""));
    }

    [Fact]
    public void RenameField_APickedField_PicksTheNewKey()
    {
        using DocumentViewModel form = Design(out Document _);
        form.SelectField("/title");

        form.RenameField("heading");

        Assert.Equal("/heading", form.Settings!.Pointer);
        Assert.Equal("heading", form.Settings.Key);
    }

    [Fact]
    public void RenameField_AKeyAlreadyInUse_ChangesNothing()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/title");

        Assert.False(form.RenameField("count"));

        Assert.False(document.IsDirty);
    }

    [Fact]
    public void RenameField_AnEmptyKey_ChangesNothing()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/title");

        Assert.False(form.RenameField(""));

        Assert.False(document.IsDirty);
    }

    [Fact]
    public void RenameField_EditMode_KeepsTheKey()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/title");
        form.IsDesignMode = false;

        Assert.False(form.RenameField("heading"));

        Assert.NotNull(JsonPointer.Resolve(document.Root, "/title"));
    }

    [Fact]
    public void RenameField_ARequiredField_FollowsTheRequiredList()
    {
        Document document = Document.Parse(
            """{ "title": "Hello" }""",
            """
            {
              "type": "object",
              "required": [ "title" ],
              "properties": { "title": { "type": "string" } }
            }
            """);
        using var form = new DocumentViewModel(document) { IsDesignMode = true };
        form.SelectField("/title");

        form.RenameField("heading");

        JsonNode? required = JsonPointer.Resolve(document.SchemaRoot, "/required/0");
        Assert.Equal("heading", required!.GetValue<string>());
    }

    [Fact]
    public void RenameField_InsideABlockListRow_RenamesEveryRow()
    {
        using DocumentViewModel form = Design(out Document document);
        form.ZoomTo("/servers/0");
        form.SelectField("/servers/0/host");

        Assert.True(form.RenameField("address"));

        Assert.Equal("web-01", JsonPointer.Resolve(document.Root, "/servers/0/address")!.GetValue<string>());
        Assert.Equal("web-02", JsonPointer.Resolve(document.Root, "/servers/1/address")!.GetValue<string>());
        Assert.Null(JsonPointer.Resolve(document.Root, "/servers/0/host"));
    }

    [Fact]
    public void RenameField_APickedField_UndoesAsOneStep()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/title");

        form.RenameField("heading");
        document.Undo();

        Assert.Equal(["title", "count", "site", "servers"], Keys(document, ""));
        Assert.Equal("Hello", JsonPointer.Resolve(document.Root, "/title")!.GetValue<string>());
    }

    [Fact]
    public void MoveFieldDown_ASchemaKey_UndoesAsOneStep()
    {
        using DocumentViewModel form = Design(out Document document);
        form.SelectField("/title");

        form.MoveFieldDown();
        document.Undo();

        Assert.Equal(["title", "count", "site", "servers"], Keys(document, ""));
    }
}
