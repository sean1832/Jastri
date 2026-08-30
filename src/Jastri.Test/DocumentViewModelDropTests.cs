using System;
using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class DocumentViewModelDropTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "required": [ "title" ],
          "properties": {
            "title": { "type": "string" },
            "count": { "type": "integer" },
            "note": { "type": "string" },
            "site": {
              "type": "object",
              "properties": {
                "name": { "type": "string" }
              }
            },
            "empty": {
              "type": "object",
              "properties": { }
            },
            "servers": {
              "type": "array",
              "items": {
                "type": "object",
                "properties": {
                  "host": { "type": "string" },
                  "port": { "type": "integer" }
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
          "note": "hi",
          "site": { "name": "Home" },
          "empty": { },
          "servers": [ { "host": "web-01", "port": 80 }, { "host": "web-02", "port": 81 } ]
        }
        """;

    private const string EmptyListDataJson = """{ "servers": [ ] }""";

    private const string EmptyListSchemaJson = """
        {
          "type": "object",
          "properties": {
            "servers": {
              "type": "array",
              "items": { "type": "object", "properties": { "host": { "type": "string" } } }
            }
          }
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

    private static string[] SchemaKeys(Document document, string pointer)
    {
        JsonNode? node = JsonPointer.Resolve(document.SchemaRoot, pointer);
        var keys = new List<string>();
        foreach (KeyValuePair<string, JsonNode?> property in (JsonObject)node!)
        {
            keys.Add(property.Key);
        }
        return keys.ToArray();
    }

    [Fact]
    public void MoveFieldTo_DownAboveALaterField_TakesTheSlotBeforeIt()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.MoveFieldTo("/title", "/note", DropEdge.Above));

        Assert.Equal(["count", "title", "note", "site", "empty", "servers"], Keys(document, ""));
    }

    [Fact]
    public void MoveFieldTo_DownBelowALaterField_TakesTheSlotAfterIt()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.MoveFieldTo("/title", "/note", DropEdge.Below));

        Assert.Equal(["count", "note", "title", "site", "empty", "servers"], Keys(document, ""));
    }

    [Fact]
    public void MoveFieldTo_UpAboveAnEarlierField_TakesTheSlotBeforeIt()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.MoveFieldTo("/note", "/title", DropEdge.Above));

        Assert.Equal(["note", "title", "count", "site", "empty", "servers"], Keys(document, ""));
    }

    [Fact]
    public void MoveFieldTo_UpBelowAnEarlierField_TakesTheSlotAfterIt()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.MoveFieldTo("/note", "/title", DropEdge.Below));

        Assert.Equal(["title", "note", "count", "site", "empty", "servers"], Keys(document, ""));
    }

    [Fact]
    public void MoveFieldTo_AReorder_MovesTheSchemaKeyWithTheDataKey()
    {
        using DocumentViewModel form = Design(out Document document);

        form.MoveFieldTo("/title", "/note", DropEdge.Below);

        Assert.Equal(["count", "note", "title", "site", "empty", "servers"], SchemaKeys(document, "/properties"));
    }

    [Fact]
    public void MoveFieldTo_TheSlotItAlreadyHolds_DoesNothing()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.False(form.MoveFieldTo("/title", "/count", DropEdge.Above));

        Assert.False(document.IsDirty);
    }

    [Fact]
    public void MoveFieldTo_EditMode_ChangesNothing()
    {
        using DocumentViewModel form = Design(out Document document);
        form.IsDesignMode = false;

        Assert.False(form.MoveFieldTo("/title", "/note", DropEdge.Below));

        Assert.False(document.IsDirty);
    }

    [Fact]
    public void MoveFieldTo_IntoAGroup_MovesTheSchemaAndTheData()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.MoveFieldTo("/count", "/site", DropEdge.Into));

        Assert.Equal(["name", "count"], Keys(document, "/site"));
        Assert.Null(JsonPointer.Resolve(document.Root, "/count"));
        Assert.NotNull(JsonPointer.Resolve(document.SchemaRoot, "/properties/site/properties/count"));
        Assert.Null(JsonPointer.Resolve(document.SchemaRoot, "/properties/count"));
    }

    [Fact]
    public void MoveFieldTo_IntoAnEmptyGroup_MovesTheField()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.MoveFieldTo("/count", "/empty", DropEdge.Into));

        Assert.Equal(["count"], Keys(document, "/empty"));
    }

    [Fact]
    public void MoveFieldTo_AboveAFieldInAGroup_TakesTheSlot()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.MoveFieldTo("/count", "/site/name", DropEdge.Above));

        Assert.Equal(["count", "name"], Keys(document, "/site"));
    }

    [Fact]
    public void MoveFieldTo_OutOfAGroup_MovesTheField()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.MoveFieldTo("/site/name", "/title", DropEdge.Above));

        Assert.Equal(["name", "title", "count", "note", "site", "empty", "servers"], Keys(document, ""));
        Assert.Empty(Keys(document, "/site"));
    }

    [Fact]
    public void MoveFieldTo_AKeyAlreadyInTheDestination_ChangesNothing()
    {
        Document document = Document.Parse(
            """{ "name": "one", "site": { "name": "two" } }""",
            """
            {
              "type": "object",
              "properties": {
                "name": { "type": "string" },
                "site": { "type": "object", "properties": { "name": { "type": "string" } } }
              }
            }
            """);
        using var form = new DocumentViewModel(document) { IsDesignMode = true };

        Assert.False(form.MoveFieldTo("/name", "/site", DropEdge.Into));

        Assert.False(document.IsDirty);
    }

    [Fact]
    public void MoveFieldTo_ARequiredField_TakesTheRuleWithIt()
    {
        using DocumentViewModel form = Design(out Document document);

        form.MoveFieldTo("/title", "/site", DropEdge.Into);

        Assert.Empty((JsonArray)JsonPointer.Resolve(document.SchemaRoot, "/required")!);
        JsonNode? moved = JsonPointer.Resolve(document.SchemaRoot, "/properties/site/required/0");
        Assert.Equal("title", moved!.GetValue<string>());
    }

    [Fact]
    public void MoveFieldTo_OutOfABlockListRow_RefusesTheDrop()
    {
        using DocumentViewModel form = Design(out Document document);
        form.ZoomTo("/servers/0");

        Assert.False(form.MoveFieldTo("/servers/0/host", "/title", DropEdge.Above));

        Assert.False(document.IsDirty);
    }

    [Fact]
    public void MoveFieldTo_IntoABlockListRow_RefusesTheDrop()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.False(form.MoveFieldTo("/title", "/servers/0/host", DropEdge.Above));

        Assert.False(document.IsDirty);
    }

    [Fact]
    public void MoveFieldTo_InsideABlockListRow_ReordersEveryRow()
    {
        using DocumentViewModel form = Design(out Document document);
        form.ZoomTo("/servers/0");

        Assert.True(form.MoveFieldTo("/servers/0/host", "/servers/0/port", DropEdge.Below));

        Assert.Equal(["port", "host"], Keys(document, "/servers/0"));
        Assert.Equal(["port", "host"], Keys(document, "/servers/1"));
    }

    [Fact]
    public void MoveFieldTo_AGroupIntoItself_RefusesTheDrop()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.False(form.MoveFieldTo("/site", "/site/name", DropEdge.Above));

        Assert.False(document.IsDirty);
    }

    [Fact]
    public void MoveFieldTo_AcrossGroups_UndoesAsOneStep()
    {
        using DocumentViewModel form = Design(out Document document);

        form.MoveFieldTo("/count", "/site", DropEdge.Into);
        document.Undo();

        Assert.Equal(["title", "count", "note", "site", "empty", "servers"], Keys(document, ""));
        Assert.Equal(["name"], Keys(document, "/site"));
    }

    [Fact]
    public void MoveFieldTo_ARefusedDrop_SaysWhy()
    {
        using DocumentViewModel form = Design(out Document _);
        form.ZoomTo("/servers/0");

        form.MoveFieldTo("/servers/0/host", "/title", DropEdge.Above);

        Assert.Contains("block list", form.Notice, StringComparison.Ordinal);
    }

    [Fact]
    public void MoveFieldTo_AGoodDrop_ClearsTheNotice()
    {
        using DocumentViewModel form = Design(out Document _);
        form.MoveFieldTo("/title", "/servers/0/host", DropEdge.Above);

        form.MoveFieldTo("/title", "/note", DropEdge.Below);

        Assert.Equal("", form.Notice);
    }

    [Fact]
    public void MarkDropTarget_APointer_MarksOnlyThatField()
    {
        using DocumentViewModel form = Design(out Document _);

        form.MarkDropTarget("/site");

        Assert.True(form.Fields[3].IsDropTarget);
        Assert.False(form.Fields[0].IsDropTarget);
    }

    [Fact]
    public void MarkDragged_APointer_MarksOnlyThatField()
    {
        using DocumentViewModel form = Design(out Document _);

        form.MarkDragged("/site");

        Assert.True(form.Fields[3].IsDragging);
        Assert.False(form.Fields[0].IsDragging);
    }

    [Fact]
    public void MarkDragged_NoPointer_ClearsTheMark()
    {
        using DocumentViewModel form = Design(out Document _);
        form.MarkDragged("/site");

        form.MarkDragged("");

        Assert.False(form.Fields[3].IsDragging);
    }

    [Fact]
    public void MarkDragged_APointer_LeavesTheDropTargetAlone()
    {
        using DocumentViewModel form = Design(out Document _);
        form.MarkDropTarget("/site");

        form.MarkDragged("/title");

        Assert.True(form.Fields[3].IsDropTarget);
    }

    [Fact]
    public void DropRefusal_OutOfABlockListRow_NamesTheBoundary()
    {
        using DocumentViewModel form = Design(out Document _);
        form.ZoomTo("/servers/0");

        string? refusal = form.DropRefusal("/servers/0/host", "/title", DropEdge.Above);

        Assert.NotNull(refusal);
        Assert.Contains("block list", refusal, StringComparison.Ordinal);
    }

    [Fact]
    public void DropRefusal_AReorder_AllowsTheDrop()
    {
        using DocumentViewModel form = Design(out Document _);

        Assert.Null(form.DropRefusal("/title", "/note", DropEdge.Below));
    }

    [Fact]
    public void IsDesignMode_TurnedOn_OpensEveryGroup()
    {
        Document document = Document.Parse(DataJson, SchemaJson);
        using var form = new DocumentViewModel(document);

        form.IsDesignMode = true;

        Assert.All(form.Fields, field =>
        {
            if (field is GroupFieldViewModel group)
                Assert.True(group.IsExpanded);
        });
    }

    [Fact]
    public void ShowTemplate_DesignMode_ShowsTheShapeInsteadOfTheRows()
    {
        Document document = Document.Parse(DataJson, SchemaJson);
        using var form = new DocumentViewModel(document);
        var list = (ListFieldViewModel)form.Fields[5];
        Assert.True(list.ShowOverview);
        Assert.False(list.ShowTemplate);

        form.IsDesignMode = true;

        Assert.True(list.ShowTemplate);
        Assert.False(list.ShowOverview);
        Assert.False(list.IsSplit);
        Assert.False(list.ShowBars);
        Assert.Equal("/servers/0", list.TemplateRow!.Pointer);
        Assert.False(list.NeedsRow);
    }

    [Fact]
    public void NeedsRow_AnEmptyBlockList_AsksForARow()
    {
        Document document = Document.Parse(
            EmptyListDataJson,
            EmptyListSchemaJson);
        using var form = new DocumentViewModel(document) { IsDesignMode = true };
        var list = (ListFieldViewModel)form.Fields[0];

        Assert.True(list.ShowTemplate);
        Assert.Null(list.TemplateRow);
        Assert.True(list.NeedsRow);
    }

    [Fact]
    public void AddFieldAt_InTheRowTemplate_LeavesTheListOpen()
    {
        using DocumentViewModel form = Design(out Document _);
        var list = (ListFieldViewModel)form.Fields[5];
        Assert.True(list.IsExpanded);

        form.AddFieldAt("text", "/servers", DropEdge.Into);

        var rebuilt = (ListFieldViewModel)form.Fields[5];
        Assert.True(rebuilt.IsExpanded);
        Assert.True(rebuilt.ShowTemplate);
    }

    [Fact]
    public void CanDragField_AKeyInAnObject_AllowsTheDrag()
    {
        using DocumentViewModel form = Design(out Document _);

        Assert.True(form.CanDragField("/title"));
        Assert.True(form.CanDragField("/site/name"));
        Assert.True(form.CanDragField("/servers/0/host"));
    }

    [Fact]
    public void CanDragField_AListRow_RefusesTheDrag()
    {
        using DocumentViewModel form = Design(out Document _);

        Assert.False(form.CanDragField("/servers/0"));
    }

    [Fact]
    public void IsDesignLeaf_AList_StaysFalseSoItsRowsAreReachable()
    {
        using DocumentViewModel form = Design(out Document _);

        Assert.False(form.Fields[5].IsDesignLeaf);
        Assert.False(form.Fields[3].IsDesignLeaf);
        Assert.True(form.Fields[0].IsDesignLeaf);
    }

    [Fact]
    public void AddFieldAt_OnAnOpenBlockListRow_WritesTheKeyIntoEveryRow()
    {
        using DocumentViewModel form = Design(out Document document);
        form.ZoomTo("/servers/0");

        Assert.True(form.AddFieldAt("text", "/servers/0/host", DropEdge.Below));

        Assert.NotNull(JsonPointer.Resolve(document.Root, "/servers/0/text"));
        Assert.NotNull(JsonPointer.Resolve(document.Root, "/servers/1/text"));
    }

    [Fact]
    public void AddFieldAt_AboveAField_TakesTheSlotBeforeIt()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.AddFieldAt("text", "/note", DropEdge.Above));

        Assert.Equal(["title", "count", "text", "note", "site", "empty", "servers"], Keys(document, ""));
        Assert.Equal(
            ["title", "count", "text", "note", "site", "empty", "servers"],
            SchemaKeys(document, "/properties"));
    }

    [Fact]
    public void AddFieldAt_BelowAField_TakesTheSlotAfterIt()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.AddFieldAt("number", "/title", DropEdge.Below));

        Assert.Equal(["title", "number", "count", "note", "site", "empty", "servers"], Keys(document, ""));
    }

    [Fact]
    public void AddFieldAt_IntoAGroup_LandsLastInside()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.AddFieldAt("text", "/site", DropEdge.Into));

        Assert.Equal(["name", "text"], Keys(document, "/site"));
    }

    [Fact]
    public void AddFieldAt_IntoAnEmptyGroup_WritesTheFirstKey()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.AddFieldAt("toggle", "/empty", DropEdge.Into));

        Assert.Equal(["toggle"], Keys(document, "/empty"));
    }

    [Fact]
    public void AddFieldAt_InTheRowTemplate_WritesTheKeyIntoEveryRow()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.AddFieldAt("text", "/servers/0/host", DropEdge.Above));

        Assert.Equal(["text", "host", "port"], Keys(document, "/servers/0"));
        Assert.Equal(["text", "host", "port"], Keys(document, "/servers/1"));
    }

    [Fact]
    public void AddRefusal_IntoABlockList_AllowsTheDrop()
    {
        using DocumentViewModel form = Design(out Document _);

        Assert.Null(form.AddRefusal("/servers", DropEdge.Into));
    }

    [Fact]
    public void AddFieldAt_IntoABlockList_LandsInTheRowTemplate()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.AddFieldAt("text", "/servers", DropEdge.Into));

        Assert.Equal(["host", "port", "text"], Keys(document, "/servers/0"));
        Assert.Equal(["host", "port", "text"], Keys(document, "/servers/1"));
        Assert.Equal(
            ["host", "port", "text"],
            SchemaKeys(document, "/properties/servers/items/properties"));
    }

    [Fact]
    public void AddFieldAt_IntoAnEmptyBlockList_MakesTheFirstRow()
    {
        Document document = Document.Parse(EmptyListDataJson, EmptyListSchemaJson);
        using var form = new DocumentViewModel(document) { IsDesignMode = true };

        Assert.True(form.AddFieldAt("text", "/servers", DropEdge.Into));

        Assert.Equal(["text"], Keys(document, "/servers/0"));
    }

    [Fact]
    public void AddRefusal_IntoAnEmptyDocument_AllowsTheDrop()
    {
        Document document = Document.Parse("{}");
        using var form = new DocumentViewModel(document) { IsDesignMode = true };

        Assert.Empty(form.Fields);
        Assert.Null(form.AddRefusal(form.CurrentPointer, DropEdge.Into));
    }

    [Fact]
    public void AddFieldAt_IntoAnEmptyDocument_WritesTheFirstKey()
    {
        Document document = Document.Parse("{}");
        using var form = new DocumentViewModel(document) { IsDesignMode = true };

        Assert.True(form.AddFieldAt("text", form.CurrentPointer, DropEdge.Into));

        Assert.Equal(["text"], Keys(document, ""));
        Assert.Equal(["text"], SchemaKeys(document, "/properties"));
    }

    [Fact]
    public void AddFieldAt_IntoAnEmptyOpenRow_WritesTheKeyIntoEveryRow()
    {
        using DocumentViewModel form = Design(out Document document);
        form.ZoomTo("/empty");

        Assert.Empty(form.Fields);
        Assert.True(form.AddFieldAt("text", form.CurrentPointer, DropEdge.Into));

        Assert.Equal(["text"], Keys(document, "/empty"));
    }

    [Fact]
    public void AddFieldAt_TheSameShapeTwice_TakesAFreeKey()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.AddFieldAt("text", "/title", DropEdge.Above));
        Assert.True(form.AddFieldAt("text", "/title", DropEdge.Above));

        Assert.Equal(["text", "text2", "title", "count", "note", "site", "empty", "servers"], Keys(document, ""));
    }

    [Fact]
    public void AddFieldAt_OneDrop_UndoesInOneStep()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.AddFieldAt("text", "/note", DropEdge.Above));
        form.Undo();

        Assert.Equal(["title", "count", "note", "site", "empty", "servers"], Keys(document, ""));
        Assert.Equal(
            ["title", "count", "note", "site", "empty", "servers"],
            SchemaKeys(document, "/properties"));
    }

    [Fact]
    public void AddFieldAt_EditMode_RefusesTheWrite()
    {
        Document document = Document.Parse(DataJson, SchemaJson);
        using var form = new DocumentViewModel(document);

        Assert.False(form.AddFieldAt("text", "/note", DropEdge.Above));

        Assert.Equal(["title", "count", "note", "site", "empty", "servers"], Keys(document, ""));
    }

    [Fact]
    public void AddRefusal_AnObjectSlot_AllowsTheDrop()
    {
        using DocumentViewModel form = Design(out Document _);

        Assert.Null(form.AddRefusal("/note", DropEdge.Above));
        Assert.Null(form.AddRefusal("/site", DropEdge.Into));
    }

    [Fact]
    public void AddRefusal_ASlotInAList_NamesTheReason()
    {
        using DocumentViewModel form = Design(out Document _);

        Assert.NotNull(form.AddRefusal("/servers/0", DropEdge.Above));
    }

    [Fact]
    public void IsDesignMode_TurnedOn_MarksEveryField()
    {
        Document document = Document.Parse(DataJson, SchemaJson);
        using var form = new DocumentViewModel(document);

        form.IsDesignMode = true;

        Assert.All(form.Fields, field => Assert.True(field.IsDesignMode));
    }
}
