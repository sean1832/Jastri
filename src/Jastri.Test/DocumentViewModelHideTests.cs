using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class DocumentViewModelHideTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "title": { "type": "string" },
            "secret": { "type": "string" },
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
          "secret": "shh",
          "tags": [ "a", "b" ],
          "site": { "name": "Home" },
          "servers": [ { "host": "web-01", "port": 80 } ]
        }
        """;

    // The eye writes the schema, so every hide test runs in the mode that allows it.
    private static DocumentViewModel Sample(out Document document)
    {
        document = Document.Parse(DataJson, SchemaJson);
        return new DocumentViewModel(document) { IsDesignMode = true };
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

    private static FieldViewModel? Field(DocumentViewModel form, string pointer)
    {
        foreach (FieldViewModel field in form.Fields)
        {
            if (field.Pointer == pointer)
                return field;
        }
        return null;
    }

    [Fact]
    public void CanHide_AnObjectKey_IsTrue()
    {
        using DocumentViewModel form = Sample(out _);

        Assert.True(Node(form, "/title").CanHide);
        Assert.True(Node(form, "/site").CanHide);
    }

    [Fact]
    public void CanHide_AnArrayRow_IsFalse()
    {
        using DocumentViewModel form = Sample(out _);
        form.ToggleNode(Node(form, "/tags"));

        Assert.False(Node(form, "/tags/0").CanHide);
    }

    [Fact]
    public void IsHidden_OnOpen_IsFalseEverywhere()
    {
        using DocumentViewModel form = Sample(out _);

        foreach (TreeNodeViewModel node in form.Nodes)
        {
            Assert.False(node.IsHidden);
        }
    }

    [Fact]
    public void ToggleHidden_ATopLevelKey_MarksTheRow()
    {
        using DocumentViewModel form = Sample(out _);

        form.ToggleHidden(Node(form, "/secret"));

        Assert.True(Node(form, "/secret").IsHidden);
    }

    [Fact]
    public void ToggleHidden_ATopLevelKey_TakesTheFieldOutOfTheForm()
    {
        using DocumentViewModel form = Sample(out _);
        Assert.NotNull(Field(form, "/secret"));

        form.ToggleHidden(Node(form, "/secret"));

        Assert.Null(Field(form, "/secret"));
        Assert.NotNull(Field(form, "/title"));
    }

    [Fact]
    public void ToggleHidden_ATopLevelKey_LeavesTheRowInTheTree()
    {
        using DocumentViewModel form = Sample(out _);

        form.ToggleHidden(Node(form, "/secret"));

        Assert.Equal("\"shh\"", Node(form, "/secret").Preview);
    }

    [Fact]
    public void ToggleHidden_ATopLevelKey_LeavesTheDataAlone()
    {
        using DocumentViewModel form = Sample(out Document document);

        form.ToggleHidden(Node(form, "/secret"));

        Assert.Equal("shh", JsonPointer.Resolve(document.Root, "/secret")?.GetValue<string>());
    }

    [Fact]
    public void ToggleHidden_Twice_PutsTheFieldBack()
    {
        using DocumentViewModel form = Sample(out _);

        form.ToggleHidden(Node(form, "/secret"));
        form.ToggleHidden(Node(form, "/secret"));

        Assert.False(Node(form, "/secret").IsHidden);
        Assert.NotNull(Field(form, "/secret"));
    }

    [Fact]
    public void ToggleHidden_Twice_DropsTheKeyRatherThanWritingFalse()
    {
        using DocumentViewModel form = Sample(out Document document);

        form.ToggleHidden(Node(form, "/secret"));
        form.ToggleHidden(Node(form, "/secret"));

        Assert.False(JsonPointer.TryResolve(document.SchemaRoot, "/properties/secret/x-hidden", out _));
    }

    [Fact]
    public void ToggleHidden_ATopLevelKey_WritesTheSchemaKeyword()
    {
        using DocumentViewModel form = Sample(out Document document);

        form.ToggleHidden(Node(form, "/secret"));

        Assert.True(JsonPointer.TryResolve(document.SchemaRoot, "/properties/secret/x-hidden", out JsonNode? flag));
        Assert.True(flag?.GetValue<bool>());
    }

    [Fact]
    public void ToggleHidden_AKeyInsideAGroup_WritesTheNestedSchemaKeyword()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.ToggleNode(Node(form, "/site"));

        form.ToggleHidden(Node(form, "/site/name"));

        Assert.True(Node(form, "/site/name").IsHidden);
        Assert.True(JsonPointer.TryResolve(
            document.SchemaRoot, "/properties/site/properties/name/x-hidden", out _));
    }

    [Fact]
    public void ToggleHidden_AKeyInsideARow_WritesTheItemSchemaKeyword()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.ToggleNode(Node(form, "/servers"));
        form.ToggleNode(Node(form, "/servers/0"));

        form.ToggleHidden(Node(form, "/servers/0/port"));

        Assert.True(JsonPointer.TryResolve(
            document.SchemaRoot, "/properties/servers/items/properties/port/x-hidden", out _));
    }

    [Fact]
    public void ToggleHidden_AnArrayRow_ChangesNothing()
    {
        using DocumentViewModel form = Sample(out _);
        form.ToggleNode(Node(form, "/tags"));

        form.ToggleHidden(Node(form, "/tags/0"));

        Assert.False(Node(form, "/tags/0").IsHidden);
        Assert.NotNull(Field(form, "/tags"));
    }

    [Fact]
    public void ToggleHidden_ThenUndo_PutsTheFieldBack()
    {
        using DocumentViewModel form = Sample(out Document document);

        form.ToggleHidden(Node(form, "/secret"));
        document.Undo();

        Assert.False(Node(form, "/secret").IsHidden);
        Assert.NotNull(Field(form, "/secret"));
    }

    [Fact]
    public void ToggleHidden_AHiddenField_StillListsItsProblems()
    {
        Document document = Document.Parse(
            """{ "title": "no" }""",
            """
            {
              "type": "object",
              "properties": { "title": { "type": "string", "minLength": 3 } }
            }
            """);
        using var form = new DocumentViewModel(document) { IsDesignMode = true };
        Assert.Single(form.Problems);

        form.ToggleHidden(Node(form, "/title"));

        Assert.Single(form.Problems);
        Assert.True(Node(form, "/title").HasError);
    }

    [Fact]
    public void ToggleHidden_ADocumentWithNoSchema_StillWorks()
    {
        Document document = Document.Parse("""{ "title": "Hello", "count": 3 }""");
        using var form = new DocumentViewModel(document) { IsDesignMode = true };

        form.ToggleHidden(Node(form, "/count"));

        Assert.True(Node(form, "/count").IsHidden);
        Assert.Null(Field(form, "/count"));
    }

    [Fact]
    public void ToggleHidden_EditMode_LeavesTheFieldOnTheForm()
    {
        using DocumentViewModel form = Sample(out Document _);
        form.IsDesignMode = false;

        form.ToggleHidden(Node(form, "/title"));

        Assert.False(Node(form, "/title").IsHidden);
        Assert.NotNull(Field(form, "/title"));
    }
}
