using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class TaggedListTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "blocks": {
              "type": "array",
              "items": {
                "oneOf": [
                  {
                    "type": "object",
                    "title": "Text block",
                    "x-row-label": "body",
                    "properties": {
                      "kind": { "type": "string", "const": "text" },
                      "body": { "type": "string" }
                    }
                  },
                  {
                    "type": "object",
                    "properties": {
                      "kind": { "type": "string", "const": "image" },
                      "src": { "type": "string" },
                      "width": { "type": "integer" }
                    }
                  }
                ]
              }
            }
          }
        }
        """;

    private const string DataJson = """
        {
          "blocks": [
            { "kind": "text", "body": "hello" },
            { "kind": "image", "src": "a.png", "width": 4 }
          ]
        }
        """;

    private static ListFieldViewModel List(DocumentViewModel form)
    {
        return (ListFieldViewModel)form.Fields[0];
    }

    // ---------------- parsing ----------------

    [Fact]
    public void Parse_ABranchedItems_ReadsTheTagKey()
    {
        FieldSchema schema = Document.Parse(DataJson, SchemaJson).FindSchema("/blocks")!;

        Assert.Equal("kind", schema.Items?.TagKey);
        Assert.Equal(2, schema.Items?.Branches.Count);
        Assert.Equal(FieldKind.Object, schema.Items?.Kind);
    }

    [Fact]
    public void Parse_ABranchedItems_LeavesNoUnknownKeyword()
    {
        FieldSchema schema = Document.Parse(DataJson, SchemaJson).FindSchema("/blocks")!;

        Assert.Empty(schema.Items!.UnknownKeywords);
    }

    [Fact]
    public void Parse_ABranchWithNoPinnedKey_IsRefused()
    {
        // picking a branch by trial matches two as often as none
        Document document = Document.Parse("""{ "x": [] }""", """
            {
              "type": "object",
              "properties": {
                "x": {
                  "type": "array",
                  "items": {
                    "oneOf": [
                      { "type": "object", "properties": { "a": { "type": "string" } } },
                      { "type": "object", "properties": { "b": { "type": "string" } } }
                    ]
                  }
                }
              }
            }
            """);

        FieldSchema schema = document.FindSchema("/x")!;
        Assert.Null(schema.Items?.TagKey);
        Assert.Empty(schema.Items!.Branches);
        Assert.Contains("oneOf", schema.Items.UnknownKeywords);
    }

    [Fact]
    public void Parse_TwoBranchesPinningTheSameValue_IsRefused()
    {
        Document document = Document.Parse("""{ "x": [] }""", """
            {
              "type": "object",
              "properties": {
                "x": {
                  "type": "array",
                  "items": {
                    "oneOf": [
                      { "type": "object", "properties": { "k": { "type": "string", "const": "a" } } },
                      { "type": "object", "properties": { "k": { "type": "string", "const": "a" } } }
                    ]
                  }
                }
              }
            }
            """);

        Assert.Null(document.FindSchema("/x")?.Items?.TagKey);
    }

    // ---------------- resolving a row ----------------

    [Fact]
    public void FindSchema_ARow_ReadsTheBranchItsTagNames()
    {
        Document document = Document.Parse(DataJson, SchemaJson);

        Assert.NotNull(document.FindSchema("/blocks/0/body"));
        Assert.NotNull(document.FindSchema("/blocks/1/width"));
    }

    [Fact]
    public void FindSchema_AKeyOfAnotherBranch_NamesNothing()
    {
        Document document = Document.Parse(DataJson, SchemaJson);

        Assert.Null(document.FindSchema("/blocks/0/width"));
        Assert.Null(document.FindSchema("/blocks/1/body"));
    }

    [Fact]
    public void Form_ARow_DrawsTheFieldsOfItsBranch()
    {
        Document document = Document.Parse(DataJson, SchemaJson);
        using var form = new DocumentViewModel(document);
        ListFieldViewModel list = List(form);

        Assert.Equal(["/blocks/0/kind", "/blocks/0/body"],
            list.Children[0].Children.Select(c => c.Pointer));
        Assert.Equal(["/blocks/1/kind", "/blocks/1/src", "/blocks/1/width"],
            list.Children[1].Children.Select(c => c.Pointer));
    }

    [Fact]
    public void Form_ARowNamingNoBranch_IsReadFromItsOwnValue()
    {
        // the row is still the user's data, so it is shown rather than drawn as an empty shape
        Document document = Document.Parse("""{ "blocks": [ { "kind": "gone", "odd": "x" } ] }""", SchemaJson);
        using var form = new DocumentViewModel(document);

        Assert.Equal(["/blocks/0/kind", "/blocks/0/odd"],
            List(form).Children[0].Children.Select(c => c.Pointer));
    }

    [Fact]
    public void RowName_ReadsTheKeyTheBranchNames()
    {
        Document document = Document.Parse(DataJson, SchemaJson);
        using var form = new DocumentViewModel(document);

        // the text branch names body; the image branch names none, so its first string wins
        Assert.Equal("hello", List(form).Children[0].RowName);
        Assert.Equal("a.png", List(form).Children[1].RowName);
    }

    // ---------------- validation ----------------

    [Fact]
    public void Validate_ARowAgainstItsBranch_ReadsTheRightRules()
    {
        Document document = Document.Parse(
            """{ "blocks": [ { "kind": "image", "src": "a.png", "width": "wide" } ] }""", SchemaJson);

        Assert.Contains(document.Validate(), e => e.Pointer == "/blocks/0/width");
    }

    [Fact]
    public void Validate_ATagNamingNoBranch_IsAnError()
    {
        Document document = Document.Parse("""{ "blocks": [ { "kind": "gone" } ] }""", SchemaJson);

        Assert.Contains(document.Validate(), e => e.Pointer == "/blocks/0");
    }

    [Fact]
    public void Validate_EveryRowMatching_IsClean()
    {
        Document document = Document.Parse(DataJson, SchemaJson);

        Assert.Empty(document.Validate());
    }

    // ---------------- adding a row ----------------

    [Fact]
    public void Branches_AreNamedByTitleThenByTag()
    {
        Document document = Document.Parse(DataJson, SchemaJson);
        using var form = new DocumentViewModel(document);

        Assert.Equal(["Text block", "image"], List(form).Branches.Select(b => b.Label));
        Assert.Equal(["text", "image"], List(form).Branches.Select(b => b.Tag));
    }

    [Fact]
    public void IsTagged_OnABranchedList_IsTrueAndNotLoose()
    {
        Document document = Document.Parse(DataJson, SchemaJson);
        using var form = new DocumentViewModel(document);

        Assert.True(List(form).IsTagged);
        Assert.False(List(form).IsLoose);
    }

    [Fact]
    public void AddBranch_WritesTheTagAndABlankOfEveryKey()
    {
        Document document = Document.Parse(DataJson, SchemaJson);
        using var form = new DocumentViewModel(document);

        List(form).AddBranch("image");

        JsonNode added = document.Root["blocks"]![2]!;
        Assert.Equal("image", added["kind"]?.GetValue<string>());
        Assert.Equal("", added["src"]?.GetValue<string>());
        Assert.Equal(0, added["width"]?.GetValue<int>());
    }

    [Fact]
    public void AddBranch_ATagNamingNoBranch_WritesNothing()
    {
        Document document = Document.Parse(DataJson, SchemaJson);
        using var form = new DocumentViewModel(document);

        List(form).AddBranch("gone");

        Assert.Equal(2, document.Root["blocks"]!.AsArray().Count);
    }

    [Fact]
    public void AddBranch_Always_TakesOneUndo()
    {
        Document document = Document.Parse(DataJson, SchemaJson);
        using var form = new DocumentViewModel(document);

        List(form).AddBranch("text");
        document.Undo();

        Assert.Equal(2, document.Root["blocks"]!.AsArray().Count);
    }

    [Fact]
    public void AddItem_ByKind_IsRefusedOnATaggedList()
    {
        Document document = Document.Parse(DataJson, SchemaJson);
        using var form = new DocumentViewModel(document);

        List(form).AddItem(FieldKind.String);

        Assert.Equal(2, document.Root["blocks"]!.AsArray().Count);
    }

    [Fact]
    public void DesignMode_ATaggedList_DrawsItsRowsRatherThanOneShape()
    {
        // no one row stands for every branch, so a row template would name the wrong shape
        Document document = Document.Parse(DataJson, SchemaJson);
        using var form = new DocumentViewModel(document) { IsDesignMode = true };

        Assert.False(List(form).ShowTemplate);
        Assert.True(List(form).ShowRows);
        Assert.Null(List(form).TemplateRow);
    }

    // ---------------- how far an edit reaches ----------------

    [Fact]
    public void CanEditKeyAt_ARowSharingABranch_IsRefusedInEditMode()
    {
        Document document = Document.Parse("""
            { "blocks": [ { "kind": "text", "body": "a" }, { "kind": "text", "body": "b" } ] }
            """, SchemaJson);
        using var form = new DocumentViewModel(document) { IsDesignMode = false };

        Assert.False(form.CanEditKeyAt("/blocks/0/body"));
    }

    [Fact]
    public void CanAddKeyAt_TheOnlyRowOfItsBranch_StillTakesTheSchemaRule()
    {
        // the branch reaches one row, but the file carries a schema outside readers hold
        Document document = Document.Parse(DataJson, SchemaJson);
        using var form = new DocumentViewModel(document) { IsDesignMode = false };

        Assert.False(form.CanAddKeyAt("/blocks/0"));
    }
}
