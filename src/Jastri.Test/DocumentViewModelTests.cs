using System.ComponentModel;
using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class DocumentViewModelTests: IDisposable
{
    private const string DataJson = """
        { "title": "Hello", "count": 3, "tagline": "Bye" }
        """;

    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "title": { "type": "string", "title": "Site title", "minLength": 3 },
            "count": { "type": "integer" },
            "tagline": { "type": "string" }
          }
        }
        """;

    private readonly string _directory;

    public DocumentViewModelTests()
    {
        _directory = Path.Combine(Path.GetTempPath(), "JastriTests-" + Path.GetRandomFileName());
        Directory.CreateDirectory(_directory);
    }

    public void Dispose()
    {
        Directory.Delete(_directory, recursive: true);
    }

    private static DocumentViewModel Sample(out Document document)
    {
        document = Document.Parse(DataJson, SchemaJson);
        return new DocumentViewModel(document);
    }

    [Fact]
    public void Fields_EditableProperties_AreListedInSchemaOrder()
    {
        DocumentViewModel viewModel = Sample(out Document document);
        Assert.Equal(3, viewModel.Fields.Count);
        Assert.Equal("/title", viewModel.Fields[0].Pointer);
        Assert.Equal("/count", viewModel.Fields[1].Pointer);
        Assert.Equal("/tagline", viewModel.Fields[2].Pointer);
    }

    [Fact]
    public void Fields_ContainerKinds_GetTheirWidget()
    {
        Document document = Document.Parse("""
            { "title": "Hello", "site": { "name": "a" }, "tags": [ "x" ] }
            """);
        using var viewModel = new DocumentViewModel(document);

        Assert.Equal(3, viewModel.Fields.Count);
        Assert.Equal("/title", viewModel.Fields[0].Pointer);
        Assert.IsType<GroupFieldViewModel>(viewModel.Fields[1]);
        Assert.Equal("/site", viewModel.Fields[1].Pointer);
        Assert.IsType<ListFieldViewModel>(viewModel.Fields[2]);
        Assert.Equal("/tags", viewModel.Fields[2].Pointer);
    }

    [Fact]
    public void Fields_HiddenProperty_IsSkipped()
    {
        Document document = Document.Parse(
            """{ "title": "Hello", "secret": "s" }""",
            """
            {
              "type": "object",
              "properties": {
                "title": { "type": "string" },
                "secret": { "type": "string", "x-hidden": true }
              }
            }
            """);
        var viewModel = new DocumentViewModel(document);
        Assert.Single(viewModel.Fields);
        Assert.Equal("/title", viewModel.Fields[0].Pointer);
    }

    [Fact]
    public void Fields_KeyWithASlash_IsEscapedInThePointer()
    {
        Document document = Document.Parse("""{ "a/b": "Hello" }""");
        var viewModel = new DocumentViewModel(document);
        Assert.Equal("/a~1b", viewModel.Fields[0].Pointer);
    }

    [Fact]
    public void Fields_OnOpen_CarryTheirValidationMessage()
    {
        Document document = Document.Parse("""{ "title": "ab" }""", SchemaJson);
        var viewModel = new DocumentViewModel(document);
        Assert.True(viewModel.Fields[0].HasError);
    }

    [Fact]
    public void Changed_SetOnAFieldPointer_RefreshesThatField()
    {
        DocumentViewModel viewModel = Sample(out Document document);
        List<string?> raised = Recorded(viewModel.Fields[0]);
        document.Set("/title", "Rewritten");
        Assert.Contains("Value", raised);
    }

    [Fact]
    public void Changed_SetABadValue_ShowsTheMessage()
    {
        DocumentViewModel viewModel = Sample(out Document document);
        document.Set("/title", "ab");
        Assert.True(viewModel.Fields[0].HasError);
        Assert.Equal("Must be at least 3 characters", viewModel.Fields[0].Error);
    }

    [Fact]
    public void Changed_SetAGoodValue_ClearsTheMessage()
    {
        DocumentViewModel viewModel = Sample(out Document document);
        document.Set("/title", "ab");
        document.Set("/title", "Hello again");
        Assert.False(viewModel.Fields[0].HasError);
    }

    [Fact]
    public void Changed_SetAnotherFieldPointer_LeavesTheFirstAlone()
    {
        DocumentViewModel viewModel = Sample(out Document document);
        List<string?> raised = Recorded(viewModel.Fields[0]);
        document.Set("/tagline", "Later");
        Assert.Empty(raised);
    }

    [Fact]
    public void Changed_SchemaEdit_RebuildsTheFields()
    {
        DocumentViewModel viewModel = Sample(out Document document);
        FieldViewModel before = viewModel.Fields[0];
        document.Set("/properties/title/title", JsonNode.Parse("\"Headline\""), EditTarget.Schema);
        Assert.NotSame(before, viewModel.Fields[0]);
        Assert.Equal("Headline", viewModel.Fields[0].Label);
    }

    [Fact]
    public void Changed_UndoOfAFieldEdit_RefreshesThatField()
    {
        DocumentViewModel viewModel = Sample(out Document document);
        document.Set("/title", "Rewritten");
        List<string?> raised = Recorded(viewModel.Fields[0]);
        document.Undo();
        Assert.Contains("Value", raised);
    }

    [Fact]
    public void FileName_ParsedDocument_ReadsUntitled()
    {
        DocumentViewModel viewModel = Sample(out Document document);
        Assert.Equal("Untitled", viewModel.FileName);
    }

    [Fact]
    public void FileName_OpenedDocument_ReadsTheFileName()
    {
        string path = Path.Combine(_directory, "content.json");
        File.WriteAllText(path, DataJson);
        Document document = Document.Open(path);
        var viewModel = new DocumentViewModel(document);
        Assert.Equal("content.json", viewModel.FileName);
    }

    [Fact]
    public void Dispose_AfterwardsTheDocumentChanges_RefreshesNothing()
    {
        DocumentViewModel viewModel = Sample(out Document document);
        List<string?> raised = Recorded(viewModel.Fields[0]);
        viewModel.Dispose();
        document.Set("/title", "Rewritten");
        Assert.Empty(raised);
    }

    private static List<string?> Recorded(INotifyPropertyChanged source)
    {
        List<string?> names = [];
        source.PropertyChanged += (_, arguments) => names.Add(arguments.PropertyName);
        return names;
    }

    [Fact]
    public void Fields_SkippedFieldInTheMiddle_KeepsTheFieldsAfterIt()
    {
        // guards the build loop against a return where it needs a continue
        Document document = Document.Parse(
            """{ "before": "a", "secret": "s", "after": "b" }""",
            """
            {
              "type": "object",
              "properties": {
                "before": { "type": "string" },
                "secret": { "type": "string", "x-hidden": true },
                "after": { "type": "string" }
              }
            }
            """);
        using var form = new DocumentViewModel(document);

        Assert.Equal(2, form.Fields.Count);
        Assert.Equal("/before", form.Fields[0].Pointer);
        Assert.Equal("/after", form.Fields[1].Pointer);
    }

    // --- Routing into a group ---

    private const string NestedSchemaJson = """
        {
          "type": "object",
          "properties": {
            "seo": {
              "type": "object",
              "properties": {
                "slug": { "type": "string" },
                "noindex": { "type": "boolean" }
              }
            }
          }
        }
        """;

    private const string NestedDataJson = """{ "seo": { "slug": "a", "noindex": false } }""";

    [Fact]
    public void Fields_ObjectKind_GetsAGroup()
    {
        Document document = Document.Parse(NestedDataJson, NestedSchemaJson);
        using var form = new DocumentViewModel(document);

        GroupFieldViewModel group = Assert.IsType<GroupFieldViewModel>(form.Fields[0]);
        Assert.Equal("/seo", group.Pointer);
        Assert.Equal(2, group.Children.Count);
    }

    [Fact]
    public void Changed_NestedValue_RefreshesThatFieldWithoutRebuilding()
    {
        Document document = Document.Parse(NestedDataJson, NestedSchemaJson);
        using var form = new DocumentViewModel(document);
        var group = (GroupFieldViewModel)form.Fields[0];
        FieldViewModel slug = group.Children[0];

        document.Set("/seo/slug", "b");

        Assert.Same(slug, group.Children[0]);   // the nested pointer is in the map, so nothing rebuilds
        Assert.Equal("b", ((StringFieldViewModel)slug).Value);
    }

    [Fact]
    public void Changed_StructureInsideAGroup_RefreshesThatGroup()
    {
        Document document = Document.Parse(NestedDataJson, NestedSchemaJson);
        using var form = new DocumentViewModel(document);
        var group = (GroupFieldViewModel)form.Fields[0];
        FieldViewModel before = group.Children[0];

        document.Remove("/seo/slug");   // Remove reports the parent, so the group refreshes

        Assert.Same(group, form.Fields[0]);
        Assert.Same(before, group.Children[0]);   // the schema fixes the child set, so nothing is replaced
        Assert.Equal("", ((StringFieldViewModel)group.Children[0]).Value);
    }

    [Fact]
    public void Changed_UndoOfAStructuralEdit_BringsTheChildrenBack()
    {
        Document document = Document.Parse(NestedDataJson, NestedSchemaJson);
        using var form = new DocumentViewModel(document);
        var group = (GroupFieldViewModel)form.Fields[0];
        document.Remove("/seo/slug");

        document.Undo();

        Assert.Equal(2, group.Children.Count);
        Assert.Equal("a", ((StringFieldViewModel)group.Children[0]).Value);
    }

    [Fact]
    public void Fields_DeepNesting_BuildsAndRoutesEveryLevel()
    {
        Document document = Document.Parse(
            """{ "a": { "b": { "c": "x" } } }""",
            """
            {
              "type": "object",
              "properties": {
                "a": {
                  "type": "object",
                  "properties": {
                    "b": {
                      "type": "object",
                      "properties": { "c": { "type": "string" } }
                    }
                  }
                }
              }
            }
            """);
        using var form = new DocumentViewModel(document);
        var outer = (GroupFieldViewModel)form.Fields[0];
        var inner = (GroupFieldViewModel)outer.Children[0];
        FieldViewModel leaf = inner.Children[0];

        Assert.Equal("/a/b/c", leaf.Pointer);

        document.Set("/a/b/c", "y");

        Assert.Same(leaf, inner.Children[0]);
        Assert.Equal("y", ((StringFieldViewModel)leaf).Value);
    }

    // A new object row seeds its own missing keys, and each seed raises Changed. Handling those
    // events must not rebuild the form, or every fold state and the scroll go with it.
    private const string RowsSchemaJson = """
        {
          "type": "object",
          "properties": {
            "people": {
              "type": "array",
              "items": {
                "type": "object",
                "properties": {
                  "name": { "type": "string" },
                  "tags": { "type": "array", "items": { "type": "string" } }
                }
              }
            }
          }
        }
        """;

    [Fact]
    public void Fields_AddingObjectRow_KeepsEveryOtherField()
    {
        Document document = Document.Parse("""{ "people": [ { "name": "a", "tags": [] } ] }""", RowsSchemaJson);
        using var form = new DocumentViewModel(document);
        var people = (ListFieldViewModel)form.Fields[0];
        var firstRow = (GroupFieldViewModel)people.Children[0];
        firstRow.IsExpanded = true;
        people.IsExpanded = true;

        people.AddItem();

        Assert.Same(people, form.Fields[0]);
        Assert.Same(firstRow, people.Children[0]);
        Assert.True(people.IsExpanded);
        Assert.True(firstRow.IsExpanded);
        Assert.Equal(2, people.Children.Count);
    }

    [Fact]
    public void Fields_AddingObjectRow_RoutesLaterEditsToTheNewRow()
    {
        Document document = Document.Parse("""{ "people": [ { "name": "a", "tags": [] } ] }""", RowsSchemaJson);
        using var form = new DocumentViewModel(document);
        var people = (ListFieldViewModel)form.Fields[0];

        people.AddItem();
        var newRow = (GroupFieldViewModel)people.Children[1];
        var newName = (StringFieldViewModel)newRow.Children[0];

        newName.Value = "b";   // the key is absent on a fresh row, so this inserts it

        Assert.Same(newRow, people.Children[1]);
        Assert.Same(newName, newRow.Children[0]);
        Assert.Equal("b", newName.Value);
    }

    [Fact]
    public void Fields_RemovingObjectRow_KeepsTheRowsThatStay()
    {
        Document document = Document.Parse(
            """{ "people": [ { "name": "a", "tags": [] }, { "name": "b", "tags": [] } ] }""",
            RowsSchemaJson);
        using var form = new DocumentViewModel(document);
        var people = (ListFieldViewModel)form.Fields[0];
        var firstRow = (GroupFieldViewModel)people.Children[0];
        firstRow.IsExpanded = true;

        people.RemoveItem(people.Children[1]);

        Assert.Same(people, form.Fields[0]);
        Assert.Same(firstRow, people.Children[0]);
        Assert.True(firstRow.IsExpanded);
        Assert.Single(people.Children);
    }
}
