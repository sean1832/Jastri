using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Test;

public class DocumentTests
{
    private static Document SampleDocument()
    {
        return Document.Parse("""
            {
              "site": { "title": "Hello", "nothing": null },
              "items": [ "first", "second" ]
            }
            """);
    }

    // --- Parse ---

    [Fact]
    public void Parse_ValidJson_ExposesRoot()
    {
        Document document = SampleDocument();
        Assert.Equal("Hello", document.Root["site"]?["title"]?.GetValue<string>());
    }

    [Fact]
    public void Parse_JsonNullRoot_Throws()
    {
        Assert.Throws<ArgumentException>(() => Document.Parse("null"));
    }

    // --- Set ---

    [Fact]
    public void Set_ObjectKey_ReplacesValue()
    {
        Document document = SampleDocument();
        document.Set("/site/title", JsonNode.Parse("\"Bye\""));
        Assert.Equal("Bye", document.Root["site"]?["title"]?.GetValue<string>());
    }

    [Fact]
    public void Set_ArrayElement_ReplacesValue()
    {
        Document document = SampleDocument();
        document.Set("/items/1", JsonNode.Parse("\"changed\""));
        Assert.Equal("changed", document.Root["items"]?[1]?.GetValue<string>());
    }

    [Fact]
    public void Set_TargetHoldingJsonNull_ReplacesValue()
    {
        // The key exists and holds JSON null. Set must treat it as present.
        Document document = SampleDocument();
        document.Set("/site/nothing", JsonNode.Parse("1"));
        Assert.Equal(1, document.Root["site"]?["nothing"]?.GetValue<int>());
    }

    [Fact]
    public void Set_NullValue_StoresJsonNull()
    {
        Document document = SampleDocument();
        document.Set("/site/title", null);
        Assert.Null(document.Root["site"]?["title"]);
        Assert.True(((JsonObject)document.Root["site"]!).ContainsKey("title"));
    }

    [Theory]
    [InlineData("")]           // the root is not settable
    [InlineData("/missing")]   // key not present; creation is Insert's job
    [InlineData("/items/5")]   // index out of range
    public void Set_BadPointer_Throws(string pointer)
    {
        Document document = SampleDocument();
        Assert.Throws<ArgumentException>(() => document.Set(pointer, JsonNode.Parse("1")));
    }

    [Fact]
    public void Set_ClonesGivenValue()
    {
        Document document = SampleDocument();
        JsonNode value = JsonNode.Parse("""{ "x": 1 }""")!;
        document.Set("/site/title", value);
        value["x"] = JsonNode.Parse("2");
        Assert.Equal(1, document.Root["site"]?["title"]?["x"]?.GetValue<int>());
    }

    [Fact]
    public void Set_FiresChanged()
    {
        Document document = SampleDocument();
        List<DocumentChange> changes = [];
        document.Changed += changes.Add;
        document.Set("/site/title", JsonNode.Parse("\"Bye\""));
        Assert.Single(changes);
        Assert.Equal("/site/title", changes[0].Pointer);
        Assert.Equal(ChangeKind.Set, changes[0].Kind);
    }

    [Fact]
    public void Set_ChangedHandlerSeesNewValue()
    {
        // The event fires after the tree is updated, never before.
        Document document = SampleDocument();
        string? seen = null;
        document.Changed += _ => seen = document.Root["site"]?["title"]?.GetValue<string>();
        document.Set("/site/title", JsonNode.Parse("\"Bye\""));
        Assert.Equal("Bye", seen);
    }

    // --- Undo and redo ---

    [Fact]
    public void Undo_AfterSet_RestoresOldValue()
    {
        Document document = SampleDocument();
        document.Set("/site/title", JsonNode.Parse("\"Bye\""));
        document.Undo();
        Assert.Equal("Hello", document.Root["site"]?["title"]?.GetValue<string>());
    }

    [Fact]
    public void Undo_TwoEdits_RestoresInReverseOrder()
    {
        Document document = SampleDocument();
        document.Set("/site/title", JsonNode.Parse("\"A\""));
        document.Set("/site/title", JsonNode.Parse("\"B\""));
        document.Undo();
        Assert.Equal("A", document.Root["site"]?["title"]?.GetValue<string>());
        document.Undo();
        Assert.Equal("Hello", document.Root["site"]?["title"]?.GetValue<string>());
    }

    [Fact]
    public void Undo_EmptyLog_DoesNothing()
    {
        Document document = SampleDocument();
        List<DocumentChange> changes = [];
        document.Changed += changes.Add;
        document.Undo();
        Assert.Empty(changes);
    }

    [Fact]
    public void Undo_FiresChanged_WithUndoKind()
    {
        Document document = SampleDocument();
        List<DocumentChange> changes = [];
        document.Set("/site/title", JsonNode.Parse("\"Bye\""));
        document.Changed += changes.Add;
        document.Undo();
        Assert.Single(changes);
        Assert.Equal("/site/title", changes[0].Pointer);
        Assert.Equal(ChangeKind.Undo, changes[0].Kind);
    }

    [Fact]
    public void Redo_AfterUndo_ReappliesValue()
    {
        Document document = SampleDocument();
        document.Set("/site/title", JsonNode.Parse("\"Bye\""));
        document.Undo();
        document.Redo();
        Assert.Equal("Bye", document.Root["site"]?["title"]?.GetValue<string>());
    }

    [Fact]
    public void Redo_FiresChanged_WithRedoKind()
    {
        Document document = SampleDocument();
        document.Set("/site/title", JsonNode.Parse("\"Bye\""));
        document.Undo();
        List<DocumentChange> changes = [];
        document.Changed += changes.Add;
        document.Redo();
        Assert.Single(changes);
        Assert.Equal(ChangeKind.Redo, changes[0].Kind);
    }

    [Fact]
    public void Set_AfterUndo_ClearsRedo()
    {
        Document document = SampleDocument();
        document.Set("/site/title", JsonNode.Parse("\"A\""));
        document.Undo();
        document.Set("/site/title", JsonNode.Parse("\"B\""));
        Assert.False(document.CanRedo);
    }

    [Fact]
    public void CanUndoCanRedo_ReflectLogState()
    {
        Document document = SampleDocument();
        Assert.False(document.CanUndo);
        Assert.False(document.CanRedo);

        document.Set("/site/title", JsonNode.Parse("\"A\""));
        Assert.True(document.CanUndo);
        Assert.False(document.CanRedo);

        document.Undo();
        Assert.False(document.CanUndo);
        Assert.True(document.CanRedo);
    }

    [Fact]
    public void UndoRedoUndo_RoundTrips()
    {
        Document document = SampleDocument();
        document.Set("/site/title", JsonNode.Parse("\"Bye\""));
        document.Undo();
        document.Redo();
        document.Undo();
        Assert.Equal("Hello", document.Root["site"]?["title"]?.GetValue<string>());
        Assert.True(document.CanRedo);
    }
}
