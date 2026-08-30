using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class FieldSettingsViewModelTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "title": { "type": "string", "title": "Page title", "description": "Shown in the tab" },
            "count": { "type": "integer" },
            "tags": { "type": "array", "items": { "type": "string" } },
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
          "tags": [ "a" ],
          "site": { "name": "Home" },
          "servers": [ { "host": "web-01" } ]
        }
        """;

    private static DocumentViewModel Sample(out Document document)
    {
        document = Document.Parse(DataJson, SchemaJson);
        return new DocumentViewModel(document);
    }

    private static TreeNodeViewModel Node(DocumentViewModel form, string pointer)
    {
        foreach (TreeNodeViewModel node in form.Nodes)
        {
            if (node.Pointer == pointer)
                return node;
        }
        throw new InvalidOperationException("No tree row for " + pointer);
    }

    private static string? SchemaText(Document document, string pointer)
    {
        if (!JsonPointer.TryResolve(document.SchemaRoot, pointer, out JsonNode? node))
            return null;
        return node?.GetValue<string>();
    }

    [Fact]
    public void Settings_OnOpen_AreEmpty()
    {
        using DocumentViewModel form = Sample(out _);

        Assert.Null(form.Settings);
        Assert.False(form.HasSettings);
    }

    [Fact]
    public void SelectField_ATopLevelKey_FillsThePanel()
    {
        using DocumentViewModel form = Sample(out _);

        form.SelectField("/title");

        Assert.True(form.HasSettings);
        Assert.Equal("/title", form.Settings?.Pointer);
        Assert.Equal("/properties/title", form.Settings?.SchemaPointer);
        Assert.Equal("title", form.Settings?.Key);
    }

    [Fact]
    public void SelectField_AKeyWithAtitle_ReadsTheLabelAndDescription()
    {
        using DocumentViewModel form = Sample(out _);

        form.SelectField("/title");

        Assert.Equal("Page title", form.Settings?.Label);
        Assert.Equal("Shown in the tab", form.Settings?.Description);
    }

    [Fact]
    public void SelectField_AKeyWithNoTitle_ReadsEmpty()
    {
        using DocumentViewModel form = Sample(out _);

        form.SelectField("/count");

        Assert.Equal("", form.Settings?.Label);
        Assert.Equal("", form.Settings?.Description);
    }

    [Fact]
    public void SelectField_AKeyInsideAGroup_NamesTheNestedSchema()
    {
        using DocumentViewModel form = Sample(out _);

        form.SelectField("/site/name");

        Assert.Equal("/properties/site/properties/name", form.Settings?.SchemaPointer);
        Assert.Equal("name", form.Settings?.Key);
    }

    [Fact]
    public void SelectField_AKeyInsideARow_NamesTheItemSchema()
    {
        using DocumentViewModel form = Sample(out _);

        form.SelectField("/servers/0/host");

        Assert.Equal("/properties/servers/items/properties/host", form.Settings?.SchemaPointer);
    }

    [Fact]
    public void SelectField_AnArrayRow_ClearsThePanel()
    {
        using DocumentViewModel form = Sample(out _);
        form.SelectField("/title");

        form.SelectField("/tags/0");

        Assert.Null(form.Settings);
    }

    [Fact]
    public void SelectField_ThePointerWithNoSchema_ClearsThePanel()
    {
        using DocumentViewModel form = Sample(out _);
        form.SelectField("/title");

        form.SelectField("/missing/deep");

        Assert.Null(form.Settings);
    }

    [Fact]
    public void SelectField_TheRoot_ClearsThePanel()
    {
        using DocumentViewModel form = Sample(out _);
        form.SelectField("/title");

        form.SelectField("");

        Assert.Null(form.Settings);
    }

    [Fact]
    public void SelectNode_ARow_FillsThePanel()
    {
        using DocumentViewModel form = Sample(out _);

        form.SelectNode(Node(form, "/title"));

        Assert.Equal("/title", form.Settings?.Pointer);
    }

    [Fact]
    public void Label_Written_LandsInTheSchema()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.SelectField("/count");

        form.Settings!.Label = "How many";

        Assert.Equal("How many", SchemaText(document, "/properties/count/title"));
    }

    [Fact]
    public void Label_Written_RenamesTheFieldInTheForm()
    {
        using DocumentViewModel form = Sample(out _);
        form.SelectField("/count");

        form.Settings!.Label = "How many";

        Assert.Equal("How many", form.Fields[1].Label);
    }

    [Fact]
    public void Label_Cleared_DropsTheKeywordRatherThanWritingEmpty()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.SelectField("/title");

        form.Settings!.Label = "";

        Assert.Null(SchemaText(document, "/properties/title/title"));
    }

    [Fact]
    public void Label_Cleared_FallsTheFormBackToTheKey()
    {
        using DocumentViewModel form = Sample(out _);
        form.SelectField("/title");

        form.Settings!.Label = "";

        Assert.Equal("title", form.Fields[0].Label);
    }

    [Fact]
    public void Description_Written_LandsInTheSchema()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.SelectField("/count");

        form.Settings!.Description = "A whole number";

        Assert.Equal("A whole number", SchemaText(document, "/properties/count/description"));
    }

    [Fact]
    public void Description_Written_ShowsAsTheFieldHint()
    {
        using DocumentViewModel form = Sample(out _);
        form.SelectField("/count");

        form.Settings!.Description = "A whole number";

        Assert.Equal("A whole number", form.Fields[1].Description);
    }

    [Fact]
    public void Label_Written_LeavesTheDataAlone()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.SelectField("/title");

        form.Settings!.Label = "Heading";

        Assert.Equal("Hello", JsonPointer.Resolve(document.Root, "/title")?.GetValue<string>());
    }

    [Fact]
    public void Label_ThenUndo_PutsTheOldLabelBack()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.SelectField("/title");
        form.Settings!.Label = "Heading";

        document.Undo();

        Assert.Equal("Page title", form.Settings!.Label);
        Assert.Equal("Page title", form.Fields[0].Label);
    }

    [Fact]
    public void Label_TypedAsOneWord_MakesOneUndoStep()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.SelectField("/title");
        FieldSettingsViewModel settings = form.Settings!;

        settings.Label = "H";
        settings.Label = "He";
        settings.Label = "Hea";
        document.Undo();

        Assert.Equal("Page title", settings.Label);
    }

    [Fact]
    public void Label_TypedAsTwoWords_MakesTwoUndoSteps()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.SelectField("/count");
        FieldSettingsViewModel settings = form.Settings!;

        settings.Label = "How";
        settings.Label = "How ";
        settings.Label = "How many";
        document.Undo();

        Assert.Equal("How ", settings.Label);
    }

    [Fact]
    public void Settings_AfterAValueEdit_StayOnTheSameField()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.SelectField("/title");
        FieldSettingsViewModel before = form.Settings!;

        document.Set("/title", "Goodbye");

        Assert.Same(before, form.Settings);
    }

    [Fact]
    public void Label_Typed_KeepsTheFieldsAndTheirFoldState()
    {
        using DocumentViewModel form = Sample(out Document _);
        var group = (GroupFieldViewModel)form.Fields[3];
        group.IsExpanded = true;
        FieldViewModel before = group.Children[0];
        form.SelectField("/site/name");

        form.Settings!.Label = "Site name";

        Assert.Same(group, form.Fields[3]);
        Assert.Same(before, group.Children[0]);
        Assert.True(group.IsExpanded);
        Assert.Equal("Site name", before.Label);
    }

    [Fact]
    public void Description_Typed_RepaintsTheHintInPlace()
    {
        using DocumentViewModel form = Sample(out Document _);
        FieldViewModel before = form.Fields[1];
        form.SelectField("/count");

        form.Settings!.Description = "How many pages";

        Assert.Same(before, form.Fields[1]);
        Assert.Equal("How many pages", before.Description);
    }

    [Fact]
    public void RemoveField_AKeyCalledTitle_StillRebuildsTheForm()
    {
        using DocumentViewModel form = Sample(out Document _);
        form.IsDesignMode = true;
        form.SelectField("/title");

        Assert.True(form.RemoveField());

        Assert.DoesNotContain(form.Fields, field => field.Pointer == "/title");
    }

    [Fact]
    public void Label_OnADocumentWithNoSchema_StillWrites()
    {
        Document document = Document.Parse("""{ "count": 3 }""");
        using var form = new DocumentViewModel(document);

        form.SelectField("/count");
        form.Settings!.Label = "How many";

        Assert.Equal("How many", SchemaText(document, "/properties/count/title"));
        Assert.Equal("How many", form.Fields[0].Label);
    }
}
