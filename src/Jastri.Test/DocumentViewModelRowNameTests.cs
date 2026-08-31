using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class DocumentViewModelRowNameTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "title": { "type": "string" },
            "servers": {
              "type": "array",
              "items": {
                "type": "object",
                "properties": {
                  "note": { "type": "string" },
                  "host": { "type": "string" },
                  "port": { "type": "integer" },
                  "tuning": {
                    "type": "object",
                    "properties": {
                      "mode": { "type": "string" }
                    }
                  }
                }
              }
            }
          }
        }
        """;

    private const string DataJson = """
        {
          "title": "Hello",
          "servers": [
            { "note": "", "host": "web-01", "port": 80, "tuning": { "mode": "fast" } },
            { "note": "spare", "host": "web-02", "port": 81, "tuning": { "mode": "slow" } }
          ]
        }
        """;

    // an untitled file carries no schema, so its rows are read from the data alone
    private const string LooseJson = """
        {
          "notes": [
            { "note": "", "host": "web-01" },
            { "note": "spare", "host": "web-02" }
          ]
        }
        """;

    private static DocumentViewModel Sample(bool designMode, out Document document)
    {
        document = Document.Parse(DataJson, SchemaJson);
        return new DocumentViewModel(document) { IsDesignMode = designMode };
    }

    private static DocumentViewModel Loose(bool designMode, out Document document)
    {
        document = Document.Parse(LooseJson);
        return new DocumentViewModel(document) { IsDesignMode = designMode };
    }

    private static string? LooseNamed(Document document)
    {
        if (!JsonPointer.TryResolve(document.SchemaRoot, "/properties/notes/x-row-label", out JsonNode? node))
            return null;
        return node?.GetValue<string>();
    }

    private static string? Named(Document document)
    {
        if (!JsonPointer.TryResolve(document.SchemaRoot, "/properties/servers/x-row-label", out JsonNode? node))
            return null;
        return node?.GetValue<string>();
    }

    private static FieldViewModel Field(DocumentViewModel form, string pointer)
    {
        foreach (FieldViewModel field in form.Fields)
        {
            if (Search(field, pointer) is { } found)
                return found;
        }
        throw new InvalidOperationException("No field for " + pointer);
    }

    private static FieldViewModel? Search(FieldViewModel field, string pointer)
    {
        if (field.Pointer == pointer)
            return field;
        foreach (FieldViewModel child in field.Children)
        {
            if (Search(child, pointer) is { } found)
                return found;
        }
        return null;
    }

    private static GroupFieldViewModel Row(DocumentViewModel form, int index)
    {
        foreach (FieldViewModel field in form.Fields)
        {
            if (field is not ListFieldViewModel list || list.Pointer != "/servers")
                continue;
            return (GroupFieldViewModel)list.Children[index];
        }
        throw new InvalidOperationException("No list at /servers");
    }

    // --- the button on the field ---

    [Fact]
    public void CanNameRow_OnARowTemplateChild_IsTrue()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);

        Assert.True(Field(form, "/servers/0/host").CanNameRow);
    }

    [Fact]
    public void CanNameRow_OutsideARowTemplate_IsFalse()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);

        Assert.False(Field(form, "/title").CanNameRow);
    }

    [Fact]
    public void CanNameRow_InsideAGroupInsideARow_IsFalse()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);

        Assert.False(Field(form, "/servers/0/tuning/mode").CanNameRow);
    }

    [Fact]
    public void CanNameRow_OnANumber_IsFalse()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);

        Assert.False(Field(form, "/servers/0/port").CanNameRow);
    }

    [Fact]
    public void ToggleRowName_Once_WritesTheKeywordOnTheList()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);

        form.ToggleRowName("/servers/0/host");

        Assert.Equal("host", Named(document));
    }

    [Fact]
    public void ToggleRowName_Once_LeavesTheRowShapeAlone()
    {
        // the rule sits on the list node, so the shape of a row is not touched
        using DocumentViewModel form = Sample(designMode: true, out Document document);

        form.ToggleRowName("/servers/0/host");

        Assert.False(JsonPointer.TryResolve(
            document.SchemaRoot, "/properties/servers/items/x-row-label", out JsonNode? _));
    }

    [Fact]
    public void ToggleRowName_Twice_DropsTheKeyword()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.ToggleRowName("/servers/0/host");

        form.ToggleRowName("/servers/0/host");

        Assert.Null(Named(document));
    }

    [Fact]
    public void ToggleRowName_OnASecondField_OverwritesTheOne()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.ToggleRowName("/servers/0/host");

        form.ToggleRowName("/servers/0/note");

        Assert.Equal("note", Named(document));
    }

    [Fact]
    public void ToggleRowName_OnANumber_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);

        Assert.False(form.ToggleRowName("/servers/0/port"));
        Assert.Null(Named(document));
    }

    [Fact]
    public void ToggleRowName_OutsideARowTemplate_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);

        Assert.False(form.ToggleRowName("/servers/0/tuning/mode"));
        Assert.Null(Named(document));
    }

    [Fact]
    public void ToggleRowName_InEditMode_Writes()
    {
        // the rule names a row and holds nothing to it, so it is set in either mode
        using DocumentViewModel form = Sample(designMode: false, out Document document);

        Assert.True(form.ToggleRowName("/servers/0/host"));
        Assert.Equal("host", Named(document));
    }

    [Fact]
    public void CanNameRow_InEditMode_IsTrue()
    {
        using DocumentViewModel form = Sample(designMode: false, out _);

        Assert.True(Field(form, "/servers/0/host").CanNameRow);
    }

    [Fact]
    public void ToggleRowName_InEditMode_ChangesTheNameTheRowShows()
    {
        using DocumentViewModel form = Sample(designMode: false, out _);
        Assert.Equal("spare", Row(form, 1).RowName);

        form.ToggleRowName("/servers/1/host");

        Assert.Equal("web-02", Row(form, 1).RowName);
    }

    [Fact]
    public void ToggleRowName_OnADocumentThatCarriesNoSchema_Writes()
    {
        using DocumentViewModel form = Loose(designMode: false, out Document document);
        Assert.False(document.IsSchemaCarried);

        Assert.True(form.ToggleRowName("/notes/0/host"));
        Assert.Equal("host", LooseNamed(document));
    }

    [Fact]
    public void ToggleRowName_OnADocumentThatCarriesNoSchema_SavesTheSchemaWithoutDeclaringAShape()
    {
        // the rule fits nowhere but the schema, so setting it saves one. It names no key and
        // holds no row to a shape, so the rows are still the truth.
        using DocumentViewModel form = Loose(designMode: false, out Document document);

        form.ToggleRowName("/notes/0/host");

        Assert.True(document.IsSchemaCarried);
        Assert.False(document.IsShapeCarried);
    }

    [Fact]
    public void ToggleRowName_OnADocumentThatCarriesNoSchema_KeepsTheRowsOnScreen()
    {
        using DocumentViewModel form = Loose(designMode: true, out _);

        form.ToggleRowName("/notes/0/host");

        ListFieldViewModel list = (ListFieldViewModel)Field(form, "/notes");
        Assert.False(list.HasRowTemplate);
        Assert.True(list.ShowRows);
    }

    [Fact]
    public void CanNameRow_WhenTheRowsDisagree_StaysOnEveryRow()
    {
        // the rule sits on the list node, which every schema holds, so no shape shared
        // between the rows is asked for
        Document document = Document.Parse("""{ "list": [ { "text": "" }, { "text": "", "number": 0 } ] }""");
        using DocumentViewModel form = new(document) { IsDesignMode = true };

        Assert.True(Field(form, "/list/0/text").CanNameRow);
        Assert.True(Field(form, "/list/1/text").CanNameRow);
    }

    [Fact]
    public void ToggleRowName_WhenTheRowsDisagree_StillNamesTheRows()
    {
        Document document = Document.Parse("""{ "list": [ { "text": "ada" }, { "text": "ben", "number": 0 } ] }""");
        using DocumentViewModel form = new(document) { IsDesignMode = false };

        Assert.True(form.ToggleRowName("/list/0/text"));

        ListFieldViewModel list = (ListFieldViewModel)Field(form, "/list");
        Assert.Equal("ada", list.Children[0].RowName);
        Assert.Equal("ben", list.Children[1].RowName);
        Assert.True(Field(form, "/list/0/text").IsRowName);
    }

    [Fact]
    public void ToggleRowName_KeywordSurvivesAReshape()
    {
        // the keyword rides on a schema read from the data, so a shape edit re-reads the
        // schema and must carry the keyword over
        Document document = Document.Parse("""{ "list": [ { "text": "ada" }, { "text": "ben" } ] }""");
        using DocumentViewModel form = new(document) { IsDesignMode = true };
        form.ToggleRowName("/list/0/text");

        document.Insert("/list/1/number", 0);

        Assert.True(Field(form, "/list/0/text").IsRowName);
    }

    [Fact]
    public void AddKey_AfterTheRowNameIsSet_StillDeclaresNoShape()
    {
        // a key added to the data alone leaves the file free to hold rows that differ
        using DocumentViewModel form = Loose(designMode: true, out Document document);
        form.ToggleRowName("/notes/0/host");

        form.AddKey("/notes/0", "text");

        Assert.False(document.IsShapeCarried);
    }

    // --- the name a row shows ---

    [Fact]
    public void RowName_WithNoKeyword_ReadsTheFirstText()
    {
        using DocumentViewModel form = Sample(designMode: false, out _);

        Assert.Equal("spare", Row(form, 1).RowName);
    }

    [Fact]
    public void RowName_WithAKeyword_ReadsTheNamedKey()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.ToggleRowName("/servers/0/host");

        Assert.Equal("web-01", Row(form, 0).RowName);
        Assert.Equal("web-02", Row(form, 1).RowName);
    }

    [Fact]
    public void RowName_AnEmptyValue_NamesNothing()
    {
        using DocumentViewModel form = Sample(designMode: false, out _);

        Assert.Equal("", Row(form, 0).RowName);
    }

    [Fact]
    public void RowName_AKeywordNamingANumber_FallsBackToTheGuess()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        document.Insert("/properties/servers/items/x-row-label", JsonValue.Create("port"), EditTarget.Schema);

        Assert.Equal("spare", Row(form, 1).RowName);
    }

    [Fact]
    public void RowName_AKeywordNamingAKeyNobodyHas_FallsBackToTheGuess()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        document.Insert("/properties/servers/items/x-row-label", JsonValue.Create("gone"), EditTarget.Schema);

        Assert.Equal("spare", Row(form, 1).RowName);
    }

    [Fact]
    public void RowName_AfterAnEditInsideTheRow_FollowsTheValue()
    {
        using DocumentViewModel form = Sample(designMode: false, out Document document);

        document.Set("/servers/1/note", JsonValue.Create("renamed"));

        Assert.Equal("renamed", Row(form, 1).RowName);
    }

    [Fact]
    public void Crumb_AndBar_ReadTheSameName()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.ToggleRowName("/servers/0/host");
        form.IsDesignMode = false;

        form.ZoomTo("/servers/1");

        Assert.Equal("web-02", form.LeafLabel);
    }

    // --- the rule follows the field ---

    [Fact]
    public void Rename_TheNamedField_FollowsIt()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.ToggleRowName("/servers/0/host");
        form.SelectField("/servers/0/host");

        form.Settings!.Key = "address";

        Assert.Equal("address", Named(document));
    }

    [Fact]
    public void Remove_TheNamedField_DropsTheKeyword()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.ToggleRowName("/servers/0/host");
        form.SelectField("/servers/0/host");

        form.RemoveField();

        Assert.Null(Named(document));
    }

    [Fact]
    public void Remove_AnotherField_KeepsTheKeyword()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.ToggleRowName("/servers/0/host");

        form.SelectField("/servers/0/note");
        form.RemoveField();

        Assert.Equal("host", Named(document));
    }

    [Fact]
    public void Move_TheNamedFieldIntoAGroup_DropsTheKeyword()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.ToggleRowName("/servers/0/host");

        form.MoveFieldTo("/servers/0/host", "/servers/0/tuning", DropEdge.Into);

        Assert.Null(Named(document));
    }

    [Fact]
    public void Move_TheNamedFieldBesideASibling_KeepsTheKeyword()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.ToggleRowName("/servers/0/host");

        form.MoveFieldTo("/servers/0/host", "/servers/0/note", DropEdge.Above);

        Assert.Equal("host", Named(document));
    }

    [Fact]
    public void IsRowName_OnTheField_MarksTheSlot()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);

        form.ToggleRowName("/servers/0/host");

        Assert.True(Field(form, "/servers/0/host").IsRowName);
        Assert.False(Field(form, "/servers/0/note").IsRowName);
    }
}
