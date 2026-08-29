using Jastri.Core;
using Jastri.Desktop.ViewModels;

namespace Jastri.Test;

public class DocumentViewModelProblemsTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "required": [ "title" ],
          "properties": {
            "title": { "type": "string", "minLength": 3 },
            "count": { "type": "integer", "maximum": 5 }
          }
        }
        """;

    private static DocumentViewModel Form(string dataJson, out Document document)
    {
        document = Document.Parse(dataJson, SchemaJson);
        return new DocumentViewModel(document);
    }

    [Fact]
    public void Problems_ADocumentThatKeepsEveryRule_IsEmpty()
    {
        using DocumentViewModel form = Form("""{ "title": "Hello", "count": 3 }""", out _);

        Assert.Empty(form.Problems);
    }

    [Fact]
    public void Problems_OnOpen_ListsEveryBrokenRule()
    {
        using DocumentViewModel form = Form("""{ "title": "a", "count": 9 }""", out _);

        Assert.Equal(2, form.Problems.Count);
        Assert.Contains(form.Problems, problem => problem.Pointer == "/title");
        Assert.Contains(form.Problems, problem => problem.Pointer == "/count");
    }

    [Fact]
    public void Problems_AMissingRequiredKey_IsListedAgainstThatKey()
    {
        using DocumentViewModel form = Form("""{ "count": 3 }""", out _);

        ValidationError problem = Assert.Single(form.Problems);
        Assert.Equal("/title", problem.Pointer);
    }

    [Fact]
    public void Problems_AfterAFix_DropTheRuleThatWasMended()
    {
        using DocumentViewModel form = Form("""{ "title": "a", "count": 9 }""", out Document document);

        document.Set("/title", "Hello");

        ValidationError problem = Assert.Single(form.Problems);
        Assert.Equal("/count", problem.Pointer);
    }

    [Fact]
    public void Problems_AfterABreak_GainThatRule()
    {
        using DocumentViewModel form = Form("""{ "title": "Hello", "count": 3 }""", out Document document);

        document.Set("/count", 9);

        ValidationError problem = Assert.Single(form.Problems);
        Assert.Equal("/count", problem.Pointer);
    }

    [Fact]
    public void Problems_AfterUndo_MatchTheDocumentAgain()
    {
        using DocumentViewModel form = Form("""{ "title": "Hello", "count": 3 }""", out Document document);

        document.Set("/count", 9);
        document.Undo();

        Assert.Empty(form.Problems);
    }

    [Fact]
    public void Problems_AfterRemovingAKey_ReportItAsMissing()
    {
        using DocumentViewModel form = Form("""{ "title": "Hello", "count": 3 }""", out Document document);

        document.Remove("/title");

        ValidationError problem = Assert.Single(form.Problems);
        Assert.Equal("/title", problem.Pointer);
    }
}
