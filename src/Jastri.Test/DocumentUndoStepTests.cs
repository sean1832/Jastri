using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Test;

public sealed class DocumentUndoStepTests : IDisposable
{
    private readonly string _directory;

    public DocumentUndoStepTests()
    {
        _directory = Path.Combine(Path.GetTempPath(), "JastriTests-" + Path.GetRandomFileName());
        Directory.CreateDirectory(_directory);
    }

    public void Dispose()
    {
        Directory.Delete(_directory, recursive: true);
    }

    private static Document SampleDocument()
    {
        return Document.Parse("""
            {
              "site": { "title": "Hello", "tagline": "Bye" },
              "items": [ "first", "second" ]
            }
            """);
    }

    private static JsonNode Text(string value)
    {
        return JsonValue.Create(value);
    }

    private static string? TitleOf(Document document)
    {
        return document.Root["site"]?["title"]?.GetValue<string>();
    }

    // --- Merge ---

    [Fact]
    public void Set_SamePointerWithSameStep_UndoesAsOneStep()
    {
        Document document = SampleDocument();
        document.Set("/site/title", Text("A"));
        document.Set("/site/title", Text("AB"), step: UndoStep.Same);
        document.Set("/site/title", Text("ABC"), step: UndoStep.Same);

        Assert.Equal("ABC", TitleOf(document));
        document.Undo();
        Assert.Equal("Hello", TitleOf(document));
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void Set_SameStep_RedoesTheWholeStep()
    {
        Document document = SampleDocument();
        document.Set("/site/title", Text("A"));
        document.Set("/site/title", Text("AB"), step: UndoStep.Same);
        document.Undo();
        document.Redo();

        Assert.Equal("AB", TitleOf(document));
    }

    [Fact]
    public void Set_SameStep_StillFiresChanged()
    {
        Document document = SampleDocument();
        List<DocumentChange> changes = [];
        document.Changed += changes.Add;

        document.Set("/site/title", Text("A"));
        document.Set("/site/title", Text("AB"), step: UndoStep.Same);

        Assert.Equal(2, changes.Count);
        Assert.All(changes, change => Assert.Equal(ChangeKind.Set, change.Kind));
    }

    // --- Refusal ---

    [Fact]
    public void Set_NewStepIsTheDefault_KeepsEveryEditSeparate()
    {
        Document document = SampleDocument();
        document.Set("/site/title", Text("A"));
        document.Set("/site/title", Text("AB"));

        document.Undo();
        Assert.Equal("A", TitleOf(document));
    }

    [Fact]
    public void Set_SameStepOnAnotherPointer_StartsANewStep()
    {
        Document document = SampleDocument();
        document.Set("/site/title", Text("A"));
        document.Set("/site/tagline", Text("B"), step: UndoStep.Same);

        document.Undo();
        Assert.Equal("Bye", document.Root["site"]?["tagline"]?.GetValue<string>());
        Assert.Equal("A", TitleOf(document));
    }

    [Fact]
    public void Set_SameStepOnAnotherTarget_StartsANewStep()
    {
        Document document = Document.Parse(
            """{ "title": "Hello" }""",
            """{ "type": "object", "properties": { "title": { "type": "string", "title": "Site title" } } }""");
        document.Set("/title", Text("A"));
        document.Set("/properties/title/title", Text("Headline"), EditTarget.Schema, UndoStep.Same);

        document.Undo();
        Assert.Equal("Site title", document.Schema.Children[0].Label);
        Assert.Equal("A", document.Root["title"]?.GetValue<string>());
    }

    [Fact]
    public void Set_SameStepAfterAContainerEdit_StartsANewStep()
    {
        Document document = SampleDocument();
        document.Insert("/items/-", Text("third"));
        document.Set("/site/title", Text("A"), step: UndoStep.Same);

        document.Undo();
        Assert.Equal("Hello", TitleOf(document));
        Assert.Equal(3, document.Root["items"]?.AsArray().Count);
    }

    [Fact]
    public void Set_SameStepAfterAnUndo_StartsANewStep()
    {
        Document document = SampleDocument();
        document.Set("/site/title", Text("A"));
        document.Set("/site/tagline", Text("B"));
        document.Undo();
        document.Set("/site/tagline", Text("C"), step: UndoStep.Same);

        document.Undo();
        Assert.Equal("Bye", document.Root["site"]?["tagline"]?.GetValue<string>());
        Assert.Equal("A", TitleOf(document));
    }

    [Fact]
    public void Set_SameStepAfterAnUndo_ClearsRedo()
    {
        Document document = SampleDocument();
        document.Set("/site/title", Text("A"));
        document.Undo();
        document.Set("/site/title", Text("B"), step: UndoStep.Same);

        Assert.False(document.CanRedo);
    }

    [Fact]
    public void Set_SameStepAfterASave_LeavesTheSavedStepAlone()
    {
        Document document = SampleDocument();
        document.Set("/site/title", Text("A"));
        document.SaveAs(Path.Combine(_directory, "content.json"));
        Assert.False(document.IsDirty);

        document.Set("/site/title", Text("AB"), step: UndoStep.Same);
        Assert.True(document.IsDirty);
    }

    [Fact]
    public void Set_SameStepInsideABatch_JoinsTheBatch()
    {
        Document document = SampleDocument();
        using (document.BeginBatch())
        {
            document.Set("/site/title", Text("A"));
            document.Set("/site/title", Text("AB"), step: UndoStep.Same);
            document.Set("/site/tagline", Text("B"), step: UndoStep.Same);
        }

        document.Undo();
        Assert.Equal("Hello", TitleOf(document));
        Assert.Equal("Bye", document.Root["site"]?["tagline"]?.GetValue<string>());
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void Set_SameStepAfterAMultiRecordBatch_StartsANewStep()
    {
        Document document = SampleDocument();
        using (document.BeginBatch())
        {
            document.Set("/site/tagline", Text("B"));
            document.Set("/site/title", Text("A"));
        }
        document.Set("/site/title", Text("AB"), step: UndoStep.Same);

        document.Undo();
        Assert.Equal("A", TitleOf(document));
    }
}
