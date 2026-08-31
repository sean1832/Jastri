using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class FieldSettingsModeTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "required": [ "title" ],
          "properties": {
            "title": { "type": "string" },
            "count": { "type": "integer" },
            "flag": { "type": "boolean" },
            "site": {
              "type": "object",
              "properties": {
                "name": { "type": "string" }
              }
            }
          }
        }
        """;

    private const string DataJson = """
        {
          "title": "Hello",
          "count": 3,
          "flag": true,
          "site": { "name": "Home" }
        }
        """;

    private static DocumentViewModel Sample(bool designMode)
    {
        return Sample(designMode, out _);
    }

    private static DocumentViewModel Sample(bool designMode, out Document document)
    {
        document = Document.Parse(DataJson, SchemaJson);
        return new DocumentViewModel(document) { IsDesignMode = designMode };
    }

    private static FieldViewModel Field(DocumentViewModel form, string pointer)
    {
        foreach (FieldViewModel field in form.Fields)
        {
            if (field.Pointer == pointer)
                return field;
        }
        throw new InvalidOperationException("No field for " + pointer);
    }

    private static JsonNode? Schema(Document document, string pointer)
    {
        JsonPointer.TryResolve(document.SchemaRoot, pointer, out JsonNode? node);
        return node;
    }

    // ----------------THE GATE----------------

    [Theory]
    [InlineData("title")]
    [InlineData("description")]
    public void CanWriteSchema_ACosmeticKeyword_IsAllowedInEditMode(string keyword)
    {
        using DocumentViewModel form = Sample(designMode: false);

        Assert.True(form.CanWriteSchema(keyword));
    }

    [Theory]
    [InlineData("x-widget")]
    [InlineData("x-hidden")]
    [InlineData("default")]
    [InlineData("required")]
    [InlineData("type")]
    [InlineData("enum")]
    public void CanWriteSchema_AShapeKeyword_IsRefusedInEditMode(string keyword)
    {
        using DocumentViewModel form = Sample(designMode: false);

        Assert.False(form.CanWriteSchema(keyword));
    }

    [Theory]
    [InlineData("x-widget")]
    [InlineData("default")]
    [InlineData("required")]
    [InlineData("type")]
    public void CanWriteSchema_AShapeKeyword_IsAllowedInDesignMode(string keyword)
    {
        using DocumentViewModel form = Sample(designMode: true);

        Assert.True(form.CanWriteSchema(keyword));
    }

    [Fact]
    public void TryWriteSchema_AShapeKeywordInEditMode_LeavesTheSchemaAlone()
    {
        using DocumentViewModel form = Sample(designMode: false, out Document document);

        Assert.False(form.TryWriteSchema("/properties/title", "x-widget", JsonValue.Create("text")));

        Assert.Null(Schema(document, "/properties/title/x-widget"));
    }

    // ----------------WIDGET----------------

    [Fact]
    public void WidgetIndex_InDesignMode_WritesTheKeyword()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/title");

        form.Settings!.WidgetIndex = 1;

        Assert.Equal("colour", Schema(document, "/properties/title/x-widget")?.GetValue<string>());
    }

    [Fact]
    public void WidgetIndex_BackToText_DropsTheKeyword()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/title");
        form.Settings!.WidgetIndex = 1;

        form.Settings!.WidgetIndex = 0;

        Assert.Null(Schema(document, "/properties/title/x-widget"));
    }

    [Fact]
    public void WidgetIndex_InEditMode_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: false, out Document document);
        form.SelectField("/title");

        form.Settings!.WidgetIndex = 2;

        Assert.Null(Schema(document, "/properties/title/x-widget"));
        Assert.Equal(0, form.Settings!.WidgetIndex);
    }

    // Every label must have a keyword behind it, or picking that entry writes nothing.
    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    public void WidgetIndex_EveryChoice_ReadsBackAsItself(int choice)
    {
        using DocumentViewModel form = Sample(designMode: true);
        form.SelectField("/title");

        form.Settings!.WidgetIndex = choice;

        Assert.Equal(choice, form.Settings!.WidgetIndex);
    }

    [Fact]
    public void WidgetChoices_AreAllReachable()
    {
        using DocumentViewModel form = Sample(designMode: true);
        form.SelectField("/title");

        Assert.Equal(3, form.Settings!.WidgetChoices.Count);
    }

    // The dropdown writes a keyword, and the form reads it back to pick the widget.
    // A name only one side knows leaves the field as a plain box.
    [Fact]
    public void WidgetIndex_ThePathChoice_BuildsAPathField()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document _);
        form.SelectField("/title");

        form.Settings!.WidgetIndex = 2;

        Assert.IsType<PathFieldViewModel>(Field(form, "/title"));
    }

    [Fact]
    public void WidgetIndex_BackToTheTextChoice_KeepsAStringField()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document _);
        form.SelectField("/title");
        form.Settings!.WidgetIndex = 1;

        form.Settings!.WidgetIndex = 0;

        Assert.IsType<StringFieldViewModel>(Field(form, "/title"));
    }

    [Fact]
    public void ShowWidget_ANumberField_IsOff()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/count");

        Assert.False(form.Settings!.ShowWidget);
    }

    // ----------------DEFAULT----------------

    [Fact]
    public void Default_OnAStringField_WritesText()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/title");

        form.Settings!.Default = "Untitled";

        Assert.Equal("Untitled", Schema(document, "/properties/title/default")?.GetValue<string>());
    }

    [Fact]
    public void Default_OnAnIntegerField_WritesANumber()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/count");

        form.Settings!.Default = "7";

        Assert.Equal(7, Schema(document, "/properties/count/default")?.GetValue<long>());
    }

    [Fact]
    public void Default_OnAnIntegerFieldGivenWords_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/count");

        form.Settings!.Default = "seven";

        Assert.Null(Schema(document, "/properties/count/default"));
    }

    [Fact]
    public void Default_Cleared_DropsTheKeyword()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/title");
        form.Settings!.Default = "Untitled";

        form.Settings!.Default = "";

        Assert.Null(Schema(document, "/properties/title/default"));
    }

    [Fact]
    public void Default_InEditMode_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: false, out Document document);
        form.SelectField("/title");

        form.Settings!.Default = "Untitled";

        Assert.Null(Schema(document, "/properties/title/default"));
        Assert.Equal("", form.Settings!.Default);
    }

    [Fact]
    public void ShowDefault_AGroup_IsOff()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/site");

        Assert.False(form.Settings!.ShowDefault);
    }

    // ----------------REQUIRED----------------

    [Fact]
    public void IsRequired_AKeyInTheList_ReadsTrue()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/title");

        Assert.True(form.Settings!.IsRequired);
    }

    [Fact]
    public void IsRequired_AKeyOutsideTheList_ReadsFalse()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/count");

        Assert.False(form.Settings!.IsRequired);
    }

    [Fact]
    public void IsRequired_TurnedOn_JoinsTheList()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/count");

        form.Settings!.IsRequired = true;

        Assert.Equal("""["title","count"]""", Schema(document, "/required")?.ToJsonString());
    }

    [Fact]
    public void IsRequired_TurnedOnInsideAGroup_MakesTheListThere()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/site/name");

        form.Settings!.IsRequired = true;

        Assert.Equal("""["name"]""", Schema(document, "/properties/site/required")?.ToJsonString());
    }

    [Fact]
    public void IsRequired_TheLastKeyTurnedOff_DropsTheList()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/title");

        form.Settings!.IsRequired = false;

        Assert.Null(Schema(document, "/required"));
    }

    [Fact]
    public void IsRequired_TurnedOn_ThenUndo_PutsTheOldListBack()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/count");
        form.Settings!.IsRequired = true;

        form.Undo();

        Assert.Equal("""["title"]""", Schema(document, "/required")?.ToJsonString());
    }

    [Fact]
    public void IsRequired_InEditMode_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: false, out Document document);
        form.SelectField("/count");

        form.Settings!.IsRequired = true;

        Assert.Equal("""["title"]""", Schema(document, "/required")?.ToJsonString());
        Assert.False(form.Settings!.IsRequired);
    }

    [Fact]
    public void CanEditShape_InEditMode_IsOff()
    {
        using DocumentViewModel form = Sample(designMode: false, out Document document);
        form.SelectField("/title");

        Assert.False(form.Settings!.CanEditShape);
    }

    [Fact]
    public void CanEditShape_AfterTheModeFlips_FollowsIt()
    {
        using DocumentViewModel form = Sample(designMode: false, out Document document);
        form.SelectField("/title");

        form.IsDesignMode = true;

        Assert.True(form.Settings!.CanEditShape);
    }

    // --- Keys on a file that carries no schema ---

    private static DocumentViewModel Inferred(bool designMode, out Document document)
    {
        document = Document.Parse(DataJson);
        return new DocumentViewModel(document) { IsDesignMode = designMode };
    }

    [Fact]
    public void CanEditKeyAt_SchemaFromAFile_FollowsTheMode()
    {
        using DocumentViewModel form = Sample(designMode: false, out Document _);

        Assert.False(form.CanEditKeyAt("/title"));

        form.IsDesignMode = true;

        Assert.True(form.CanEditKeyAt("/title"));
    }

    [Fact]
    public void CanEditKeyAt_SchemaReadFromTheData_IsOnInEitherMode()
    {
        using DocumentViewModel form = Inferred(designMode: false, out Document document);

        Assert.False(document.IsSchemaCarried);
        Assert.True(form.CanEditKeyAt("/title"));
    }

    [Fact]
    public void CanEditKeyAt_RowOfAShapedList_IsRefusedInEditMode()
    {
        // every row shares the shape, so the edit reaches rows the user is not pointing at
        Document document = Document.Parse("""
            { "links": [ { "label": "a" }, { "label": "b" } ] }
            """);
        using var form = new DocumentViewModel(document) { IsDesignMode = false };

        Assert.False(form.CanEditKeyAt("/links/0/label"));
    }

    [Fact]
    public void CanEditKeyAt_RowOfALooseList_IsAllowedInEditMode()
    {
        // the rows share no shape, so the edit reaches the one row
        Document document = Document.Parse("""
            { "blocks": [ { "label": "a" }, [ 1 ] ] }
            """);
        using var form = new DocumentViewModel(document) { IsDesignMode = false };

        Assert.False(document.IsSchemaCarried);
        Assert.True(form.CanEditKeyAt("/blocks/0/label"));
    }

    [Fact]
    public void RenameField_OnAnInferredSchema_LeavesTheFileCarryingNoSchema()
    {
        // writing the schema half would emit a sidecar, and the next open would lock the keys
        using DocumentViewModel form = Inferred(designMode: false, out Document document);
        form.SelectField("/title");
        form.RenameField("heading");

        string path = Path.Combine(Path.GetTempPath(), Path.GetRandomFileName() + ".json");
        string sidecar = Path.ChangeExtension(path, ".schema.json");
        try
        {
            document.SaveAs(path);
            Assert.False(File.Exists(sidecar));
        }
        finally
        {
            File.Delete(path);
            File.Delete(sidecar);
        }
    }

    [Fact]
    public void RenameField_OnAnInferredSchema_ReachesTheFormThroughTheNewSchema()
    {
        using DocumentViewModel form = Inferred(designMode: false, out Document document);
        form.SelectField("/title");

        form.RenameField("heading");

        Assert.Equal(FieldKind.String, document.FindSchema("/heading")?.Kind);
        Assert.Null(document.FindSchema("/title"));
    }

    [Fact]
    public void CanEditKey_SchemaReadFromTheData_IsOnWhileTheShapeStaysLocked()
    {
        using DocumentViewModel form = Inferred(designMode: false, out Document _);
        form.SelectField("/title");

        Assert.True(form.Settings!.CanEditKey);
        Assert.False(form.Settings!.CanEditShape);
    }

    [Fact]
    public void RenameField_InEditModeOnAnInferredSchema_Renames()
    {
        using DocumentViewModel form = Inferred(designMode: false, out Document document);
        form.SelectField("/title");

        Assert.True(form.RenameField("heading"));
        Assert.Equal("Hello", document.Root["heading"]?.GetValue<string>());
        Assert.Null(document.Root["title"]);
    }

    [Fact]
    public void RemoveField_InEditModeOnAnInferredSchema_Removes()
    {
        using DocumentViewModel form = Inferred(designMode: false, out Document document);
        form.SelectField("/count");

        Assert.True(form.RemoveField());
        Assert.Null(document.Root["count"]);
    }

    [Fact]
    public void RenameField_InEditModeOnASchemaFromAFile_IsRefused()
    {
        // outside readers hold a supplied schema, so the key stays guarded
        using DocumentViewModel form = Sample(designMode: false, out Document document);
        form.SelectField("/title");

        Assert.False(form.RenameField("heading"));
        Assert.Equal("Hello", document.Root["title"]?.GetValue<string>());
    }

    [Fact]
    public void RemoveField_InEditModeOnASchemaFromAFile_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: false, out Document document);
        form.SelectField("/count");

        Assert.False(form.RemoveField());
        Assert.NotNull(document.Root["count"]);
    }
    // --- Adding a key ---

    [Fact]
    public void CanAddKeyAt_InEditModeOnASchemaFromAFile_IsOff()
    {
        // a carried schema is a contract outside readers hold, so a key edit is design work
        using DocumentViewModel form = Sample(designMode: false, out Document _);

        Assert.False(form.CanAddKeyAt(""));
    }

    [Fact]
    public void CanAddKeyAt_InDesignModeOnASchemaFromAFile_IsOn()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document _);

        Assert.True(form.CanAddKeyAt(""));
    }

    [Fact]
    public void CanAddKeyAt_InDesignModeAfterAShapeEdit_StaysOn()
    {
        // reordering writes the schema, which must not shut the control the reorder came from
        using DocumentViewModel form = Inferred(designMode: true, out Document document);
        form.SelectField("/count");
        form.MoveFieldUp();

        Assert.True(document.IsSchemaCarried);
        Assert.True(form.CanAddKeyAt(""));
    }

    [Fact]
    public void CanAddKeyAt_SchemaReadFromTheData_IsOnInEditMode()
    {
        using DocumentViewModel form = Inferred(designMode: false, out Document _);

        Assert.True(form.CanAddKeyAt(""));
        Assert.True(form.CanAddKeyAt("/site"));
    }

    [Fact]
    public void CanAddKeyAt_AValueRatherThanAnObject_IsOff()
    {
        using DocumentViewModel form = Inferred(designMode: false, out Document _);

        Assert.False(form.CanAddKeyAt("/title"));
    }

    [Fact]
    public void CanAddKeyAt_RowOfAShapedList_IsRefusedInEditMode()
    {
        Document document = Document.Parse("""
            { "links": [ { "label": "a" }, { "label": "b" } ] }
            """);
        using var form = new DocumentViewModel(document) { IsDesignMode = false };

        Assert.False(form.CanAddKeyAt("/links/0"));
    }

    [Fact]
    public void AddKey_OnTheRootObject_AddsABlankOfThatKind()
    {
        using DocumentViewModel form = Inferred(designMode: false, out Document document);

        Assert.True(form.AddKey("", "text"));

        Assert.Equal("", document.Root["text"]?.GetValue<string>());
        Assert.Equal(FieldKind.String, document.FindSchema("/text")?.Kind);
    }

    [Theory]
    [InlineData("number", "0")]
    [InlineData("toggle", "false")]
    [InlineData("group", "{}")]
    [InlineData("list", "[]")]
    public void AddKey_ByKind_WritesTheBlankValueOfThatKind(string template, string expectedJson)
    {
        using DocumentViewModel form = Inferred(designMode: false, out Document document);

        form.AddKey("/site", template);

        Assert.True(JsonNode.DeepEquals(document.Root["site"]![template], JsonNode.Parse(expectedJson)));
    }

    [Fact]
    public void AddKey_TwiceWithTheSameKind_TakesAFreeKey()
    {
        using DocumentViewModel form = Inferred(designMode: false, out Document document);

        form.AddKey("/site", "text");
        form.AddKey("/site", "text");

        Assert.NotNull(document.Root["site"]!["text"]);
        Assert.NotNull(document.Root["site"]!["text2"]);
    }

    [Fact]
    public void AddKey_Always_TakesOneUndo()
    {
        using DocumentViewModel form = Inferred(designMode: false, out Document document);

        form.AddKey("", "text");
        document.Undo();

        Assert.Null(document.Root["text"]);
    }

    [Fact]
    public void AddKey_InEditModeOnASchemaFromAFile_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: false, out Document document);

        Assert.False(form.AddKey("", "text"));
        Assert.Null(document.Root["text"]);
    }

    [Fact]
    public void AddKey_InDesignModeOnASchemaFromAFile_WritesTheSchemaAsWell()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);

        Assert.True(form.AddKey("", "text"));

        Assert.NotNull(document.Root["text"]);
        Assert.Equal(FieldKind.String, document.FindSchema("/text")?.Kind);
    }

    [Fact]
    public void AddKey_OnALooseRow_ReachesThatRowAlone()
    {
        Document document = Document.Parse("""
            { "blocks": [ { "label": "a" }, { "label": "b", "extra": 1 } ] }
            """);
        using var form = new DocumentViewModel(document) { IsDesignMode = false };

        form.AddKey("/blocks/0", "text");

        Assert.NotNull(document.Root["blocks"]![0]!["text"]);
        Assert.Null(document.Root["blocks"]![1]!["text"]);
    }
    [Fact]
    public void AddKey_InsideAnEmptyGroup_ReachesTheForm()
    {
        // the change lands on the container, and a container only refreshes its values
        Document document = Document.Parse("""{ "a": 1, "group": {} }""");
        using var form = new DocumentViewModel(document) { IsDesignMode = false };

        Assert.True(form.AddKey("/group", "text"));

        FieldViewModel group = Field(form, "/group");
        Assert.Single(group.Children);
        Assert.Equal("/group/text", group.Children[0].Pointer);
    }

    [Fact]
    public void AddKey_InsideAGroupAddedToALooseList_ReachesTheForm()
    {
        Document document = Document.Parse("""{ "blocks": [ "a", 1, {} ] }""");
        using var form = new DocumentViewModel(document) { IsDesignMode = false };

        Assert.True(form.AddKey("/blocks/2", "text"));

        // a loose row is read from its own value, so the form is the only place the key shows
        Assert.NotNull(document.Root["blocks"]![2]!["text"]);
        Assert.Single(Field(form, "/blocks").Children[2].Children);
    }

    [Fact]
    public void RemoveField_OnAnInferredSchema_ReachesTheForm()
    {
        using DocumentViewModel form = Inferred(designMode: false, out Document document);
        form.SelectField("/count");

        Assert.True(form.RemoveField());
        Assert.Throws<InvalidOperationException>(() => Field(form, "/count"));
    }
    [Fact]
    public void AddKey_InsideAGroupRow_LeavesEveryFoldAboveItAlone()
    {
        Document document = Document.Parse("""{ "list": [ {} ] }""");
        using var form = new DocumentViewModel(document) { IsDesignMode = false };

        var list = (ListFieldViewModel)Field(form, "/list");
        list.IsExpanded = true;
        list.SelectedItem = list.Children[0];

        form.AddKey("/list/0", "text");

        // the group rebuilds its own fields, so nothing holding it is thrown away
        Assert.Same(list, Field(form, "/list"));
        Assert.True(list.IsExpanded);
        Assert.True(list.Children[0].IsOpen);
        Assert.Single(list.Children[0].Children);
    }

    [Fact]
    public void AddKey_BesideAStandingField_KeepsThatField()
    {
        // a rebuilt field takes a new view, which holds none of the folds, scroll or focus of
        // the old one. A key landing beside a list says nothing about the list.
        Document document = Document.Parse("""{ "group": { "inner": [ "a" ] } }""");
        using var form = new DocumentViewModel(document) { IsDesignMode = false };

        var inner = (ListFieldViewModel)Field(form, "/group").Children[0];
        inner.IsExpanded = true;

        form.AddKey("/group", "text");

        Assert.Same(inner, Field(form, "/group").Children[0]);
        Assert.True(inner.IsExpanded);
    }

    [Fact]
    public void RemoveKey_BesideAStandingField_KeepsTheFieldAboveIt()
    {
        Document document = Document.Parse("""{ "group": { "inner": [ "a" ], "spare": "x" } }""");
        using var form = new DocumentViewModel(document) { IsDesignMode = false };

        var inner = (ListFieldViewModel)Field(form, "/group").Children[0];
        inner.IsExpanded = true;
        form.SelectField("/group/spare");

        Assert.True(form.RemoveField());

        Assert.Same(inner, Field(form, "/group").Children[0]);
        Assert.True(inner.IsExpanded);
        Assert.Single(Field(form, "/group").Children);
    }
    [Fact]
    public void RemoveField_AfterAShapeEditOnAnInferredSchema_TakesTheKeyOutOfBoth()
    {
        // a caption is written to the schema, so from then on the file carries one and a key
        // edit must write it. A data-only remove left the field on screen holding nothing.
        using DocumentViewModel form = Inferred(designMode: true, out Document document);
        form.SelectField("/title");
        form.Settings!.Label = "Caption";

        form.SelectField("/count");
        Assert.True(form.RemoveField());

        Assert.Null(document.Root["count"]);
        Assert.Null(document.FindSchema("/count"));
    }

    [Fact]
    public void IsSchemaCarried_AfterAShapeEdit_IsOn()
    {
        using DocumentViewModel form = Inferred(designMode: true, out Document document);

        Assert.False(document.IsSchemaCarried);

        form.SelectField("/title");
        form.Settings!.Label = "Caption";

        Assert.True(document.IsSchemaCarried);
    }
}
