using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class ListFieldViewModelTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "tags": {
              "type": "array",
              "title": "Tags",
              "items": { "type": "string" }
            },
            "counts": {
              "type": "array",
              "title": "Counts",
              "items": { "type": "integer", "default": 7 }
            },
            "links": {
              "type": "array",
              "title": "Links",
              "items": {
                "type": "object",
                "properties": {
                  "label": { "type": "string", "title": "Label" },
                  "url": { "type": "string", "title": "URL" }
                }
              }
            },
            "rows": {
              "type": "array",
              "title": "Rows",
              "items": {
                "type": "array",
                "items": { "type": "integer" }
              }
            },
            "loose": { "type": "array", "title": "Loose" }
          }
        }
        """;

    private static ListFieldViewModel List(string key, string dataJson, out Document document)
    {
        document = Document.Parse(dataJson, SchemaJson);
        foreach (FieldSchema child in document.Schema.Children)
        {
            if (child.Key == key)
                return new ListFieldViewModel(document, child, "/" + key, new HashSet<string>(StringComparer.Ordinal), depth: 0);
        }
        throw new ArgumentException($"No such key: {key}", nameof(key));
    }

    private static JsonArray Stored(Document document, string key)
    {
        return (JsonArray)document.Root[key]!;
    }

    private static ListFieldViewModel FormList(DocumentViewModel form, string pointer)
    {
        foreach (FieldViewModel field in form.Fields)
        {
            if (field.Pointer == pointer)
                return (ListFieldViewModel)field;
        }
        throw new ArgumentException($"No such list: {pointer}", nameof(pointer));
    }

    // --- Rows ---

    [Fact]
    public void Items_Always_MatchTheData()
    {
        ListFieldViewModel list = List("tags", """{ "tags": [ "a", "b", "c" ] }""", out Document _);

        Assert.Equal(3, list.Children.Count);
        Assert.Equal(3, list.ItemCount);
        Assert.True(list.HasItems);
    }

    [Fact]
    public void Items_Always_GetPositionalPointers()
    {
        ListFieldViewModel list = List("tags", """{ "tags": [ "a", "b" ] }""", out Document _);

        Assert.Equal("/tags/0", list.Children[0].Pointer);
        Assert.Equal("/tags/1", list.Children[1].Pointer);
    }

    [Fact]
    public void Items_ScalarElements_GetTheWidgetForTheirKind()
    {
        ListFieldViewModel tags = List("tags", """{ "tags": [ "a" ], "counts": [ 1 ] }""", out Document document);
        var counts = new ListFieldViewModel(document, document.Schema.Children[1], "/counts", new HashSet<string>(StringComparer.Ordinal), depth: 0);

        Assert.IsType<StringFieldViewModel>(tags.Children[0]);
        Assert.IsType<NumberFieldViewModel>(counts.Children[0]);
    }

    [Fact]
    public void Items_ObjectElements_GetGroups()
    {
        ListFieldViewModel list = List("links", """{ "links": [ { "label": "Home", "url": "/" } ] }""", out Document _);

        GroupFieldViewModel row = Assert.IsType<GroupFieldViewModel>(list.Children[0]);
        Assert.Equal("/links/0", row.Pointer);
        Assert.Equal("/links/0/label", row.Children[0].Pointer);
    }

    [Fact]
    public void Items_EmptyArray_HoldsNothing()
    {
        ListFieldViewModel list = List("tags", """{ "tags": [] }""", out Document _);

        Assert.Empty(list.Children);
        Assert.False(list.HasItems);
        Assert.Equal(0, list.ItemCount);
    }

    // --- An array the data does not have ---

    [Fact]
    public void Construct_KeyIsMissing_MakesTheArray()
    {
        ListFieldViewModel list = List("tags", """{ }""", out Document document);

        Assert.IsType<JsonArray>(document.Root["tags"]);
        Assert.Empty(list.Children);
    }

    [Fact]
    public void Construct_KeyIsMissing_MarksTheDocumentDirty()
    {
        // a known trade-off: a schema array the data lacks is an edit, so the file opens dirty
        List("tags", """{ }""", out Document document);

        Assert.True(document.CanUndo);
        Assert.True(document.IsDirty);
    }

    [Fact]
    public void Construct_KeyIsThere_WritesNothing()
    {
        List("tags", """{ "tags": [ "a" ] }""", out Document document);

        Assert.False(document.CanUndo);
    }

    // --- Adding ---

    [Fact]
    public void AddItem_StringItems_AppendsAnEmptyString()
    {
        ListFieldViewModel list = List("tags", """{ "tags": [ "a" ] }""", out Document document);

        list.AddItem();

        Assert.Equal(2, Stored(document, "tags").Count);
        Assert.Equal("", Stored(document, "tags")[1]!.GetValue<string>());
    }

    [Fact]
    public void AddItem_ItemsHaveADefault_UsesIt()
    {
        Document document = Document.Parse("""{ "counts": [] }""", SchemaJson);
        var list = new ListFieldViewModel(document, document.Schema.Children[1], "/counts", new HashSet<string>(StringComparer.Ordinal), depth: 0);

        list.AddItem();

        Assert.Equal(7, Stored(document, "counts")[0]!.GetValue<int>());
    }

    [Fact]
    public void AddItem_ObjectItems_AppendsARowHoldingEveryKey()
    {
        // a row born empty drifts from the screen, and the first keystroke then makes two rows
        // disagree, which drops an inferred shape mid edit
        ListFieldViewModel list = List("links", """{ "links": [] }""", out Document document);

        list.AddItem();

        JsonObject row = Assert.IsType<JsonObject>(Stored(document, "links")[0]);
        Assert.Equal("", row["label"]!.GetValue<string>());
        Assert.Equal("", row["url"]!.GetValue<string>());
    }

    [Fact]
    public void AddItem_OnAShapeReadFromTheData_KeepsTheRowsInAgreement()
    {
        // the shape is read from the rows, so a new row holding fewer keys would break it
        Document document = Document.Parse("""{ "list": [ { "text": "", "text2": "" } ] }""");
        var list = new ListFieldViewModel(
            document, document.Schema.Children[0], "/list", new HashSet<string>(StringComparer.Ordinal), depth: 0);

        list.AddItem();
        document.Set("/list/1/text", "hello");

        Assert.True(JsonPointer.TryResolve(document.Root, "/list/1/text2", out _));
        Assert.NotNull(document.Schema.Children[0].Items);
    }

    [Fact]
    public void AddItem_ObjectItemsHoldingAGroup_InstantiatesTheWholeShape()
    {
        Document document = Document.Parse("""{ "list": [ { "name": "", "meta": { "tag": "" } } ] }""");
        var list = new ListFieldViewModel(
            document, document.Schema.Children[0], "/list", new HashSet<string>(StringComparer.Ordinal), depth: 0);

        list.AddItem();

        Assert.True(JsonPointer.TryResolve(document.Root, "/list/1/meta/tag", out _));
    }

    [Fact]
    public void AddItem_Always_ShowsTheRowAfterARefresh()
    {
        ListFieldViewModel list = List("tags", """{ "tags": [ "a" ] }""", out Document _);

        list.AddItem();
        list.RefreshValue();

        Assert.Equal(2, list.Children.Count);
        Assert.Equal("/tags/1", list.Children[1].Pointer);
    }

    [Fact]
    public void IsLoose_NoItemsInTheSchema_IsTrue()
    {
        ListFieldViewModel list = List("loose", """{ "loose": [] }""", out Document document);

        Assert.True(list.IsLoose);

        // there is no shape to instantiate, so the shaped add writes nothing
        list.AddItem();

        Assert.False(document.CanUndo);
    }

    [Fact]
    public void IsLoose_ItemsInTheSchema_IsFalse()
    {
        ListFieldViewModel list = List("tags", """{ "tags": [] }""", out Document _);

        Assert.False(list.IsLoose);
    }

    // --- Loose lists ---

    [Theory]
    [InlineData(FieldKind.String, "\"\"")]
    [InlineData(FieldKind.Number, "0")]
    [InlineData(FieldKind.Boolean, "false")]
    [InlineData(FieldKind.Object, "{}")]
    [InlineData(FieldKind.Array, "[]")]
    public void AddItem_ByKind_AppendsTheBlankValueOfThatKind(FieldKind kind, string expectedJson)
    {
        ListFieldViewModel list = List("loose", """{ "loose": [] }""", out Document document);

        list.AddItem(kind);

        JsonArray stored = Stored(document, "loose");
        Assert.Single(stored);
        Assert.True(JsonNode.DeepEquals(stored[0], JsonNode.Parse(expectedJson)));
    }

    [Fact]
    public void AddItem_ByKind_BuildsARowOfThatKind()
    {
        ListFieldViewModel list = List("loose", """{ "loose": [ "a" ] }""", out Document _);

        list.AddItem(FieldKind.Object);
        list.RefreshValue();

        Assert.Equal(2, list.Children.Count);
        Assert.IsType<GroupFieldViewModel>(list.Children[1]);
        Assert.Equal("/loose/1", list.Children[1].Pointer);
    }

    [Fact]
    public void AddItem_ByKindOnAShapedList_WritesNothing()
    {
        // a row of another kind would break the shape every other row shares
        ListFieldViewModel list = List("tags", """{ "tags": [ "a" ] }""", out Document document);

        list.AddItem(FieldKind.Boolean);

        Assert.False(document.CanUndo);
        Assert.Single(Stored(document, "tags"));
    }

    [Fact]
    public void Children_NoItemsInTheSchema_ReadEachRowFromItsOwnValue()
    {
        ListFieldViewModel list = List("loose", """
            { "loose": [ "a", 1, true, { "k": "v" }, [ 2 ] ] }
            """, out Document _);

        Assert.Equal(5, list.Children.Count);
        Assert.IsType<StringFieldViewModel>(list.Children[0]);
        Assert.IsType<NumberFieldViewModel>(list.Children[1]);
        Assert.IsType<BooleanFieldViewModel>(list.Children[2]);
        Assert.IsType<GroupFieldViewModel>(list.Children[3]);
        Assert.IsType<ListFieldViewModel>(list.Children[4]);
    }

    [Fact]
    public void Children_NoItemsInTheSchema_FoldOnlyTheRowsThatHoldFields()
    {
        ListFieldViewModel list = List("loose", """
            { "loose": [ "a", { "k": "v" } ] }
            """, out Document _);

        Assert.False(list.Children[0].IsContainer);
        Assert.True(list.Children[1].IsContainer);
    }

    [Fact]
    public void RefreshValue_ALooseRowChangesKind_RebuildsThatRow()
    {
        // the row is read from its own value, so a kept row would draw the old widget
        ListFieldViewModel list = List("loose", """{ "loose": [ "a" ] }""", out Document document);
        Assert.IsType<StringFieldViewModel>(list.Children[0]);

        document.Set("/loose/0", JsonValue.Create(7));
        list.RefreshValue();

        Assert.IsType<NumberFieldViewModel>(list.Children[0]);
    }

    [Fact]
    public void RowName_ALooseObjectRow_IsNamedByItsFirstText()
    {
        // nothing in the schema names the row, so it is read from its own value
        ListFieldViewModel list = List("loose", """
            { "loose": [ { "label": "Home", "url": "/" } ] }
            """, out Document _);

        Assert.Equal("Home", list.Children[0].RowName);
    }

    // --- Removing ---

    [Fact]
    public void RemoveItem_Always_DropsThatRow()
    {
        ListFieldViewModel list = List("tags", """{ "tags": [ "a", "b", "c" ] }""", out Document document);

        list.RemoveItem(list.Children[1]);

        Assert.Equal(2, Stored(document, "tags").Count);
        Assert.Equal("a", Stored(document, "tags")[0]!.GetValue<string>());
        Assert.Equal("c", Stored(document, "tags")[1]!.GetValue<string>());
    }

    // --- Reordering ---

    [Fact]
    public void MoveItemUp_MiddleRow_SwapsWithTheOneAbove()
    {
        ListFieldViewModel list = List("tags", """{ "tags": [ "a", "b", "c" ] }""", out Document document);

        int slot = list.MoveItemUp(list.Children[1]);

        Assert.Equal(0, slot);
        Assert.Equal("b", Stored(document, "tags")[0]!.GetValue<string>());
        Assert.Equal("a", Stored(document, "tags")[1]!.GetValue<string>());
    }

    [Fact]
    public void MoveItemDown_MiddleRow_SwapsWithTheOneBelow()
    {
        ListFieldViewModel list = List("tags", """{ "tags": [ "a", "b", "c" ] }""", out Document document);

        int slot = list.MoveItemDown(list.Children[1]);

        Assert.Equal(2, slot);
        Assert.Equal("c", Stored(document, "tags")[1]!.GetValue<string>());
        Assert.Equal("b", Stored(document, "tags")[2]!.GetValue<string>());
    }

    [Fact]
    public void MoveItemUp_FirstRow_DoesNothing()
    {
        ListFieldViewModel list = List("tags", """{ "tags": [ "a", "b" ] }""", out Document document);

        int slot = list.MoveItemUp(list.Children[0]);

        Assert.Equal(-1, slot);
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void MoveItemDown_LastRow_DoesNothing()
    {
        ListFieldViewModel list = List("tags", """{ "tags": [ "a", "b" ] }""", out Document document);

        int slot = list.MoveItemDown(list.Children[1]);

        Assert.Equal(-1, slot);
        Assert.False(document.CanUndo);
    }

    // --- Rows that hold other fields ---

    [Fact]
    public void IsContainer_ObjectItems_IsTrue()
    {
        ListFieldViewModel list = List("links", """{ "links": [ { "label": "Home" } ] }""", out Document _);
        Assert.True(list.Children[0].IsContainer);
    }

    [Fact]
    public void IsContainer_ScalarItems_IsFalse()
    {
        ListFieldViewModel list = List("tags", """{ "tags": [ "a" ] }""", out Document _);
        Assert.False(list.Children[0].IsContainer);
    }

    [Fact]
    public void IsContainer_ListItems_IsTrue()
    {
        // a list of lists has no layout of its own, because the row asks what it holds
        ListFieldViewModel list = List("rows", """{ "rows": [ [ 1, 2 ] ] }""", out Document _);

        Assert.True(list.Children[0].IsContainer);
        Assert.IsType<ListFieldViewModel>(list.Children[0]);
    }

    [Fact]
    public void SelectedItem_NothingPicked_NoRowIsOpen()
    {
        ListFieldViewModel list = List("links", """{ "links": [ { "label": "Home" } ] }""", out Document _);

        Assert.Null(list.SelectedItem);
        Assert.False(list.Children[0].IsOpen);
    }

    [Fact]
    public void SelectedItem_RowIsPicked_FoldsItOpen()
    {
        ListFieldViewModel list = List("links", """{ "links": [ { "label": "Home" } ] }""", out Document _);

        list.SelectedItem = list.Children[0];

        Assert.True(list.Children[0].IsOpen);
    }

    [Fact]
    public void SelectedItem_ARowOfValues_NeverOpens()
    {
        ListFieldViewModel list = List("tags", """{ "tags": [ "a" ] }""", out Document _);

        list.SelectedItem = list.Children[0];

        Assert.False(list.Children[0].IsOpen);
    }

    [Fact]
    public void SelectedItem_ARowHoldingAList_FoldsItOpen()
    {
        ListFieldViewModel list = List("rows", """{ "rows": [ [ 1, 2 ] ] }""", out Document _);

        list.SelectedItem = list.Children[0];

        Assert.True(list.Children[0].IsOpen);
    }

    [Fact]
    public void SelectedItem_AfterARebuild_StaysOnTheSameIndex()
    {
        ListFieldViewModel list = List("links", """
            { "links": [ { "label": "a" }, { "label": "b" }, { "label": "c" } ] }
            """, out Document _);
        list.SelectedItem = list.Children[1];

        list.RefreshValue();

        Assert.NotNull(list.SelectedItem);
        Assert.Equal("/links/1", list.SelectedItem!.Pointer);
    }

    [Fact]
    public void SelectedItem_TheOpenRowIsRemoved_FallsBackToTheLast()
    {
        ListFieldViewModel list = List("links", """
            { "links": [ { "label": "a" }, { "label": "b" } ] }
            """, out Document _);
        list.SelectedItem = list.Children[1];

        list.RemoveItem(list.Children[1]);
        list.RefreshValue();

        Assert.Equal("/links/0", list.SelectedItem!.Pointer);
    }

    [Fact]
    public void SelectedItem_EveryRowIsRemoved_Clears()
    {
        ListFieldViewModel list = List("links", """{ "links": [ { "label": "a" } ] }""", out Document _);
        list.SelectedItem = list.Children[0];

        list.RemoveItem(list.Children[0]);
        list.RefreshValue();

        Assert.Null(list.SelectedItem);
    }

    // --- Errors ---

    [Fact]
    public void RefreshError_RowIsWrong_LeavesTheHeaderClean()
    {
        // Validate on an array returns its rows' errors, and each row already shows its own
        Document document = Document.Parse(
            """{ "tags": [ "ab" ] }""",
            """
            {
              "type": "object",
              "properties": {
                "tags": {
                  "type": "array",
                  "items": { "type": "string", "minLength": 5 }
                }
              }
            }
            """);
        var list = new ListFieldViewModel(document, document.Schema.Children[0], "/tags", new HashSet<string>(StringComparer.Ordinal), depth: 0);

        list.RefreshError();

        Assert.False(list.HasError);
        Assert.True(list.Children[0].HasError);
    }

    // --- Refresh ---

    [Fact]
    public void RefreshValue_SameCount_KeepsTheRows()
    {
        ListFieldViewModel list = List("tags", """{ "tags": [ "a", "b" ] }""", out Document _);
        FieldViewModel before = list.Children[0];

        list.RefreshValue();

        Assert.Same(before, list.Children[0]);
        Assert.Equal(2, list.Children.Count);
    }

    // --- Through the form ---

    [Fact]
    public void Form_ArrayKind_GetsAList()
    {
        Document document = Document.Parse("""{ "tags": [ "a" ] }""", SchemaJson);
        using var form = new DocumentViewModel(document);

        ListFieldViewModel list = Assert.IsType<ListFieldViewModel>(form.Fields[0]);
        Assert.Equal("/tags", list.Pointer);
    }

    [Fact]
    public void Form_AddARow_GrowsTheList()
    {
        Document document = Document.Parse("""{ "tags": [ "a" ] }""", SchemaJson);
        using var form = new DocumentViewModel(document);
        var list = (ListFieldViewModel)form.Fields[0];

        list.AddItem();   // Insert reports the parent, so the list refreshes itself

        Assert.Equal(2, list.ItemCount);
        Assert.Same(list, form.Fields[0]);
    }

    [Fact]
    public void Form_AddARow_KeepsTheRowsAlreadyThere()
    {
        Document document = Document.Parse("""{ "tags": [ "a", "b" ] }""", SchemaJson);
        using var form = new DocumentViewModel(document);
        var list = (ListFieldViewModel)form.Fields[0];
        FieldViewModel first = list.Children[0];
        FieldViewModel second = list.Children[1];

        list.AddItem();

        Assert.Equal(3, list.ItemCount);
        Assert.Same(first, list.Children[0]);
        Assert.Same(second, list.Children[1]);
    }

    [Fact]
    public void Form_RemoveARow_KeepsTheRowsAboveIt()
    {
        Document document = Document.Parse("""{ "tags": [ "a", "b", "c" ] }""", SchemaJson);
        using var form = new DocumentViewModel(document);
        var list = (ListFieldViewModel)form.Fields[0];
        FieldViewModel first = list.Children[0];

        list.RemoveItem(list.Children[2]);

        Assert.Equal(2, list.ItemCount);
        Assert.Same(first, list.Children[0]);
    }

    [Fact]
    public void Form_MoveTheOpenRowUp_FollowsItToItsNewSlot()
    {
        Document document = Document.Parse(
            """{ "links": [ { "label": "a" }, { "label": "b" }, { "label": "c" } ] }""", SchemaJson);
        using var form = new DocumentViewModel(document);
        ListFieldViewModel list = FormList(form, "/links");
        list.SelectedItem = list.Children[2];

        list.MoveItemUp(list.Children[2]);

        Assert.Same(list.Children[1], list.SelectedItem);
        Assert.Equal("c", ((StringFieldViewModel)list.Children[1].Children[0]).Value);
    }

    [Fact]
    public void Form_MoveTheOpenRowDown_FollowsItToItsNewSlot()
    {
        Document document = Document.Parse(
            """{ "links": [ { "label": "a" }, { "label": "b" }, { "label": "c" } ] }""", SchemaJson);
        using var form = new DocumentViewModel(document);
        ListFieldViewModel list = FormList(form, "/links");
        list.SelectedItem = list.Children[0];

        list.MoveItemDown(list.Children[0]);

        Assert.Same(list.Children[1], list.SelectedItem);
        Assert.Equal("a", ((StringFieldViewModel)list.Children[1].Children[0]).Value);
    }

    [Fact]
    public void Form_MoveARowThatIsNotOpen_LeavesTheOpenRowAlone()
    {
        Document document = Document.Parse(
            """{ "links": [ { "label": "a" }, { "label": "b" }, { "label": "c" } ] }""", SchemaJson);
        using var form = new DocumentViewModel(document);
        ListFieldViewModel list = FormList(form, "/links");
        list.SelectedItem = list.Children[0];

        list.MoveItemUp(list.Children[2]);

        Assert.Same(list.Children[0], list.SelectedItem);
    }

    [Fact]
    public void Form_AddAnObjectRow_LeavesTheOpenRowOpen()
    {
        Document document = Document.Parse("""{ "links": [ { "label": "a" } ] }""", SchemaJson);
        using var form = new DocumentViewModel(document);
        ListFieldViewModel list = FormList(form, "/links");
        list.SelectedItem = list.Children[0];
        FieldViewModel open = list.Children[0];

        list.AddItem();

        Assert.Same(open, list.SelectedItem);
        Assert.True(open.IsOpen);
    }

    [Fact]
    public void Form_RemoveARow_ShiftsTheRowsAfterIt()
    {
        Document document = Document.Parse("""{ "tags": [ "a", "b" ] }""", SchemaJson);
        using var form = new DocumentViewModel(document);
        var list = (ListFieldViewModel)form.Fields[0];

        list.RemoveItem(list.Children[0]);

        Assert.Single(list.Children);
        Assert.Equal("/tags/0", list.Children[0].Pointer);
        Assert.Equal("b", ((StringFieldViewModel)list.Children[0]).Value);
    }

    [Fact]
    public void Form_RemoveARow_TheRemainingRowsStillRoute()
    {
        Document document = Document.Parse("""{ "tags": [ "a", "b" ] }""", SchemaJson);
        using var form = new DocumentViewModel(document);
        var list = (ListFieldViewModel)form.Fields[0];
        list.RemoveItem(list.Children[0]);
        FieldViewModel row = list.Children[0];

        document.Set("/tags/0", "z");

        Assert.Same(row, list.Children[0]);
        Assert.Equal("z", ((StringFieldViewModel)row).Value);
    }

    [Fact]
    public void Form_UndoOfARemove_BringsTheRowBack()
    {
        Document document = Document.Parse("""{ "tags": [ "a", "b" ] }""", SchemaJson);
        using var form = new DocumentViewModel(document);
        var list = (ListFieldViewModel)form.Fields[0];
        list.RemoveItem(list.Children[0]);

        document.Undo();

        Assert.Equal(2, list.ItemCount);
        Assert.Equal("a", ((StringFieldViewModel)list.Children[0]).Value);
    }

    [Fact]
    public void Form_ListInsideAGroup_Routes()
    {
        Document document = Document.Parse(
            """{ "seo": { "tags": [ "a" ] } }""",
            """
            {
              "type": "object",
              "properties": {
                "seo": {
                  "type": "object",
                  "properties": {
                    "tags": { "type": "array", "items": { "type": "string" } }
                  }
                }
              }
            }
            """);
        using var form = new DocumentViewModel(document);
        var group = (GroupFieldViewModel)form.Fields[0];
        var list = (ListFieldViewModel)group.Children[0];

        list.AddItem();

        Assert.Equal("/seo/tags", list.Pointer);
        Assert.Equal(2, list.ItemCount);
    }
    [Fact]
    public void SelectedItem_AnOpenRow_IsRememberedAcrossARebuild()
    {
        // the form is rebuilt whenever its shape changes, and a forgotten row folds shut
        var openFolds = new HashSet<string>(StringComparer.Ordinal);
        Document document = Document.Parse("""{ "links": [ { "label": "a" }, { "label": "b" } ] }""");
        FieldSchema schema = document.Schema.Children[0];

        var list = new ListFieldViewModel(document, schema, "/links", openFolds, depth: 0);
        list.SelectedItem = list.Children[1];

        var rebuilt = new ListFieldViewModel(document, schema, "/links", openFolds, depth: 0);

        Assert.Same(rebuilt.Children[1], rebuilt.SelectedItem);
        Assert.True(rebuilt.Children[1].IsOpen);
    }

    [Fact]
    public void AddItem_AContainerRow_OpensIt()
    {
        // the user adds a list to put something in it, so it lands open
        Document document = Document.Parse("""{ "outer": [] }""");
        using var form = new DocumentViewModel(document) { IsDesignMode = false };
        var outer = (ListFieldViewModel)form.Fields[0];

        outer.AddItem(FieldKind.Array);

        Assert.Same(outer.Children[0], outer.SelectedItem);
        Assert.True(outer.Children[0].IsOpen);
    }

    [Fact]
    public void AddItem_AContainerRow_WhileAnotherIsOpen_LeavesTheOpenOneAlone()
    {
        Document document = Document.Parse("""{ "outer": [] }""");
        using var form = new DocumentViewModel(document) { IsDesignMode = false };
        var outer = (ListFieldViewModel)form.Fields[0];
        outer.AddItem(FieldKind.Array);
        FieldViewModel open = outer.Children[0];

        outer.AddItem(FieldKind.Array);

        Assert.Same(open, outer.SelectedItem);
    }

    [Fact]
    public void AddItem_AValueRow_OpensNothing()
    {
        Document document = Document.Parse("""{ "outer": [] }""");
        using var form = new DocumentViewModel(document) { IsDesignMode = false };
        var outer = (ListFieldViewModel)form.Fields[0];

        outer.AddItem(FieldKind.String);

        Assert.Null(outer.SelectedItem);
    }
}
