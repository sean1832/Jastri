using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class GroupFieldViewModelTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "title": { "type": "string", "title": "Title" },
            "seo": {
              "type": "object",
              "title": "SEO",
              "properties": {
                "slug": { "type": "string", "title": "Slug" },
                "noindex": { "type": "boolean", "title": "Hide from search" }
              }
            }
          }
        }
        """;

    private static GroupFieldViewModel Group(string dataJson, out Document document)
    {
        document = Document.Parse(dataJson, SchemaJson);
        return new GroupFieldViewModel(document, document.Schema.Children[1], "/seo", new HashSet<string>(StringComparer.Ordinal), depth: 0);
    }

    // --- Children ---

    [Fact]
    public void Children_Always_FollowTheSchemaOrder()
    {
        GroupFieldViewModel group = Group("""{ "seo": { "slug": "a", "noindex": false } }""", out Document _);

        Assert.Equal(2, group.Children.Count);
        Assert.Equal("Slug", group.Children[0].Label);
        Assert.Equal("Hide from search", group.Children[1].Label);
    }

    [Fact]
    public void Children_Always_GetNestedPointers()
    {
        GroupFieldViewModel group = Group("""{ "seo": { "slug": "a", "noindex": false } }""", out Document _);

        Assert.Equal("/seo/slug", group.Children[0].Pointer);
        Assert.Equal("/seo/noindex", group.Children[1].Pointer);
    }

    [Fact]
    public void Children_Always_GetTheWidgetForTheirKind()
    {
        GroupFieldViewModel group = Group("""{ "seo": { "slug": "a", "noindex": false } }""", out Document _);

        Assert.IsType<StringFieldViewModel>(group.Children[0]);
        Assert.IsType<BooleanFieldViewModel>(group.Children[1]);
    }

    [Fact]
    public void Children_Hidden_AreSkipped()
    {
        Document document = Document.Parse(
            """{ "group": { "shown": "a", "secret": "b", "tags": [] } }""",
            """
            {
              "type": "object",
              "properties": {
                "group": {
                  "type": "object",
                  "properties": {
                    "shown": { "type": "string" },
                    "secret": { "type": "string", "x-hidden": true },
                    "tags": { "type": "array", "items": { "type": "string" } }
                  }
                }
              }
            }
            """);
        var group = new GroupFieldViewModel(document, document.Schema.Children[0], "/group", new HashSet<string>(StringComparer.Ordinal), depth: 0);

        Assert.Equal(2, group.Children.Count);
        Assert.Equal("/group/shown", group.Children[0].Pointer);
        Assert.Equal("/group/tags", group.Children[1].Pointer);
    }

    // --- Writing through a child ---

    [Fact]
    public void Child_Set_WritesAtTheNestedPointer()
    {
        GroupFieldViewModel group = Group("""{ "seo": { "slug": "a", "noindex": false } }""", out Document document);

        ((StringFieldViewModel)group.Children[0]).Value = "hello";

        Assert.Equal("hello", document.Root["seo"]?["slug"]?.GetValue<string>());
    }

    // --- A group the data does not have ---

    [Fact]
    public void Construct_KeyIsMissing_MakesTheObject()
    {
        GroupFieldViewModel group = Group("""{ "title": "x" }""", out Document document);

        Assert.NotNull(document.Root["seo"]);
        Assert.Equal(2, group.Children.Count);
    }

    [Fact]
    public void Construct_KeyIsMissing_MarksTheDocumentDirty()
    {
        // a known trade-off: a schema group the data lacks is an edit, so the file opens dirty
        Group("""{ "title": "x" }""", out Document document);

        Assert.True(document.CanUndo);
        Assert.True(document.IsDirty);
    }

    [Fact]
    public void Construct_KeyIsThere_WritesNothing()
    {
        Group("""{ "seo": { "slug": "a", "noindex": false } }""", out Document document);

        Assert.False(document.CanUndo);
    }

    [Fact]
    public void Child_SetAfterTheGroupWasMade_Writes()
    {
        GroupFieldViewModel group = Group("""{ "title": "x" }""", out Document document);

        ((StringFieldViewModel)group.Children[0]).Value = "hello";

        Assert.Equal("hello", document.Root["seo"]?["slug"]?.GetValue<string>());
    }

    // --- Folding ---

    [Fact]
    public void IsExpanded_New_IsClosed()
    {
        GroupFieldViewModel group = Group("""{ "seo": { "slug": "a", "noindex": false } }""", out Document _);
        Assert.False(group.IsExpanded);
    }

    [Fact]
    public void IsExpanded_Set_RaisesTheChange()
    {
        GroupFieldViewModel group = Group("""{ "seo": { "slug": "a", "noindex": false } }""", out Document _);
        List<string?> names = [];
        group.PropertyChanged += (_, arguments) => names.Add(arguments.PropertyName);

        group.IsExpanded = true;
        group.IsExpanded = true;   // the same value raises nothing

        Assert.Equal([nameof(GroupFieldViewModel.IsExpanded)], names);
    }

    // --- Errors ---

    [Fact]
    public void RefreshError_ChildIsWrong_LeavesTheHeaderClean()
    {
        // Validate on an object returns its children's errors, and each child already shows its own
        Document document = Document.Parse(
            """{ "seo": { "slug": "ab" } }""",
            """
            {
              "type": "object",
              "properties": {
                "seo": {
                  "type": "object",
                  "properties": { "slug": { "type": "string", "minLength": 5 } }
                }
              }
            }
            """);
        var group = new GroupFieldViewModel(document, document.Schema.Children[0], "/seo", new HashSet<string>(StringComparer.Ordinal), depth: 0);

        group.RefreshError();

        Assert.False(group.HasError);
        Assert.True(group.Children[0].HasError);
    }

    // --- Refresh ---

    [Fact]
    public void RefreshValue_Always_KeepsTheChildren()
    {
        GroupFieldViewModel group = Group("""{ "seo": { "slug": "a", "noindex": false } }""", out Document _);
        FieldViewModel before = group.Children[0];

        group.RefreshValue();

        Assert.Same(before, group.Children[0]);
        Assert.Equal(2, group.Children.Count);
    }

    [Fact]
    public void RefreshValue_AfterAnEdit_ShowsTheNewValue()
    {
        GroupFieldViewModel group = Group("""{ "seo": { "slug": "a", "noindex": false } }""", out Document document);
        var slug = (StringFieldViewModel)group.Children[0];

        document.Set("/seo/slug", "b");
        group.RefreshValue();

        Assert.Same(slug, group.Children[0]);
        Assert.Equal("b", slug.Value);
    }
}
