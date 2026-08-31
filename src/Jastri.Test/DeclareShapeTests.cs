using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class DeclareShapeTests
{
    private const string DataJson = """
        {
          "medias": [
            { "type": "video", "src": "a.mp4", "alt": "one", "isHero": true },
            { "type": "image", "src": "b.avif", "alt": "two" },
            { "type": "text", "title": "T", "content": "body" },
            { "type": "video", "src": "c.mp4", "alt": "three", "aspectRatio": "1/1" }
          ]
        }
        """;

    private static DocumentViewModel Design(out Document document)
    {
        document = Document.Parse(DataJson);
        return new DocumentViewModel(document) { IsDesignMode = true };
    }

    private static JsonArray Rows(Document document)
    {
        return (JsonArray)JsonPointer.Resolve(document.Root, "/medias")!;
    }

    private static string[] Keys(JsonNode? node)
    {
        var keys = new List<string>();
        foreach (KeyValuePair<string, JsonNode?> property in (JsonObject)node!)
        {
            keys.Add(property.Key);
        }
        return keys.ToArray();
    }

    private static ListFieldViewModel List(DocumentViewModel form)
    {
        foreach (FieldViewModel field in form.Fields)
        {
            if (field is ListFieldViewModel list)
                return list;
        }
        throw new InvalidOperationException("No list on the form.");
    }

    [Fact]
    public void DescribeItems_OneShape_HoldsEveryKeyAnyRowHolds()
    {
        Document document = Document.Parse(DataJson);

        JsonNode? items = Document.DescribeItems(Rows(document));

        Assert.NotNull(items);
        Assert.Equal(
            new[] { "type", "src", "alt", "isHero", "title", "content", "aspectRatio" },
            Keys(items!["properties"]));
        Assert.Equal("boolean", (string?)items["properties"]!["isHero"]!["type"]);
    }

    [Fact]
    public void DescribeItems_ATag_MakesOneBranchPerValue()
    {
        Document document = Document.Parse(DataJson);

        JsonNode? items = Document.DescribeItems(Rows(document), "type");

        Assert.NotNull(items);
        JsonArray oneOf = (JsonArray)items!["oneOf"]!;
        Assert.Equal(3, oneOf.Count);
        Assert.Equal("video", (string?)oneOf[0]!["properties"]!["type"]!["const"]);
        Assert.Equal(
            new[] { "type", "src", "alt", "isHero", "aspectRatio" },
            Keys(oneOf[0]!["properties"]));
        Assert.Equal(new[] { "type", "title", "content" }, Keys(oneOf[2]!["properties"]));
    }

    [Fact]
    public void DescribeItems_ARowMissingTheTag_ReturnsNull()
    {
        Document document = Document.Parse("""{ "rows": [ { "type": "a" }, { "name": "b" } ] }""");
        var rows = (JsonArray)JsonPointer.Resolve(document.Root, "/rows")!;

        Assert.Null(Document.DescribeItems(rows, "type"));
    }

    [Fact]
    public void DescribeItems_ARowThatIsNoObject_ReturnsNull()
    {
        Document document = Document.Parse("""{ "rows": [ { "type": "a" }, "loose" ] }""");
        var rows = (JsonArray)JsonPointer.Resolve(document.Root, "/rows")!;

        Assert.Null(Document.DescribeItems(rows));
    }

    [Fact]
    public void DeclareListShape_OneShape_MakesTheListShaped()
    {
        using DocumentViewModel form = Design(out Document document);

        Assert.True(form.DeclareListShape("/medias", null));

        Assert.True(document.IsShapeCarried);
        Assert.NotNull(document.FindSchema("/medias")?.Items);
        Assert.True(List(form).IsShaped);
    }

    [Fact]
    public void DeclareListShape_OneShape_LeavesTheRowsUntouched()
    {
        using DocumentViewModel form = Design(out Document document);

        form.DeclareListShape("/medias", null);

        Assert.Equal(new[] { "type", "title", "content" }, Keys(JsonPointer.Resolve(document.Root, "/medias/2")));
        Assert.Empty(document.Validate());
    }

    [Fact]
    public void DeclareListShape_ATag_MakesTheListTagged()
    {
        using DocumentViewModel form = Design(out Document _);

        Assert.True(form.DeclareListShape("/medias", "type"));

        ListFieldViewModel list = List(form);
        Assert.True(list.IsTagged);
        Assert.Equal(3, list.Branches.Count);
    }

    [Fact]
    public void AddBranch_ADeclaredTag_LandsARowHoldingItsShape()
    {
        using DocumentViewModel form = Design(out Document document);
        form.DeclareListShape("/medias", "type");

        List(form).AddBranch("video");

        JsonNode? row = JsonPointer.Resolve(document.Root, "/medias/4");
        Assert.Equal(new[] { "type", "src", "alt", "isHero", "aspectRatio" }, Keys(row));
        Assert.Equal("video", (string?)row!["type"]);
    }

    [Fact]
    public void DeclareListShape_EditMode_WritesNothing()
    {
        using DocumentViewModel form = Design(out Document document);
        form.IsDesignMode = false;

        Assert.False(form.DeclareListShape("/medias", null));

        Assert.Null(document.FindSchema("/medias")?.Items);
        Assert.False(document.IsShapeCarried);
    }

    [Fact]
    public void DeclareListShape_AShapedList_WritesNothing()
    {
        using DocumentViewModel form = Design(out Document _);
        form.DeclareListShape("/medias", null);

        Assert.False(form.DeclareListShape("/medias", null));
    }

    [Fact]
    public void DeclareListShape_Undo_TakesTheShapeBack()
    {
        using DocumentViewModel form = Design(out Document document);
        form.DeclareListShape("/medias", "type");

        document.Undo();

        Assert.Null(document.FindSchema("/medias")?.Items);
    }

    [Fact]
    public void TagCandidates_OnlyAKeyInEveryRowWithTwoValues()
    {
        using DocumentViewModel form = Design(out Document _);

        Assert.Equal(new[] { "type" }, List(form).TagCandidates);
    }

    [Fact]
    public void CanDeclareShape_FollowsTheMode()
    {
        using DocumentViewModel form = Design(out Document _);

        Assert.True(List(form).CanDeclareShape);
        form.IsDesignMode = false;
        Assert.False(List(form).CanDeclareShape);
    }
}
