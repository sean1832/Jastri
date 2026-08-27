using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Test;

public class DocumentBatchTests
{
    private static Document SampleDocument()
    {
        return Document.Parse("""
            {
              "site": { "title": "Hello", "tagline": "World" },
              "items": [ "first", "second" ]
            }
            """);
    }

    // --- One step ---

    [Fact]
    public void Batch_TwoSets_UndoesAsOneStep()
    {
        Document document = SampleDocument();
        using (document.BeginBatch())
        {
            document.Set("/site/title", JsonNode.Parse("\"A\""));
            document.Set("/site/tagline", JsonNode.Parse("\"B\""));
        }

        document.Undo();
        Assert.Equal("Hello", document.Root["site"]?["title"]?.GetValue<string>());
        Assert.Equal("World", document.Root["site"]?["tagline"]?.GetValue<string>());
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void Batch_TwoSets_RedoesAsOneStep()
    {
        Document document = SampleDocument();
        using (document.BeginBatch())
        {
            document.Set("/site/title", JsonNode.Parse("\"A\""));
            document.Set("/site/tagline", JsonNode.Parse("\"B\""));
        }

        document.Undo();
        document.Redo();
        Assert.Equal("A", document.Root["site"]?["title"]?.GetValue<string>());
        Assert.Equal("B", document.Root["site"]?["tagline"]?.GetValue<string>());
        Assert.False(document.CanRedo);
    }

    [Fact]
    public void Batch_MixedMutators_UndoesAsOneStep()
    {
        // The shape a key rename takes: insert the new key, drop the old one.
        Document document = SampleDocument();
        using (document.BeginBatch())
        {
            document.Insert("/site/heading", JsonNode.Parse("\"Hello\""));
            document.Remove("/site/title");
        }

        document.Undo();
        JsonObject site = (JsonObject)document.Root["site"]!;
        Assert.False(site.ContainsKey("heading"));
        Assert.Equal("Hello", site["title"]?.GetValue<string>());
    }

    [Fact]
    public void Batch_AcrossContainers_UndoesAsOneStep()
    {
        Document document = SampleDocument();
        using (document.BeginBatch())
        {
            document.Set("/site/title", JsonNode.Parse("\"A\""));
            document.Insert("/items/-", JsonNode.Parse("\"third\""));
        }

        document.Undo();
        Assert.Equal("Hello", document.Root["site"]?["title"]?.GetValue<string>());
        Assert.Equal(2, ((JsonArray)document.Root["items"]!).Count);
    }

    [Fact]
    public void Batch_SingleEdit_BehavesLikeAPlainEdit()
    {
        Document document = SampleDocument();
        using (document.BeginBatch())
        {
            document.Set("/site/title", JsonNode.Parse("\"A\""));
        }

        Assert.True(document.CanUndo);
        document.Undo();
        Assert.Equal("Hello", document.Root["site"]?["title"]?.GetValue<string>());
    }

    [Fact]
    public void Batch_Empty_PushesNothing()
    {
        Document document = SampleDocument();
        using (document.BeginBatch())
        {
        }

        Assert.False(document.CanUndo);
    }

    [Fact]
    public void Batch_AfterUndo_ClearsRedo()
    {
        Document document = SampleDocument();
        document.Set("/site/title", JsonNode.Parse("\"A\""));
        document.Undo();
        using (document.BeginBatch())
        {
            document.Set("/site/tagline", JsonNode.Parse("\"B\""));
        }

        Assert.False(document.CanRedo);
    }

    // --- Nesting ---

    [Fact]
    public void Batch_Nested_JoinsTheOutermost()
    {
        Document document = SampleDocument();
        using (document.BeginBatch())
        {
            document.Set("/site/title", JsonNode.Parse("\"A\""));
            using (document.BeginBatch())
            {
                document.Set("/site/tagline", JsonNode.Parse("\"B\""));
            }

            Assert.False(document.CanUndo);   // the inner scope must not close the step
        }

        document.Undo();
        Assert.Equal("Hello", document.Root["site"]?["title"]?.GetValue<string>());
        Assert.Equal("World", document.Root["site"]?["tagline"]?.GetValue<string>());
    }

    // --- Changed ---

    [Fact]
    public void Batch_HoldsChangedUntilTheScopeCloses()
    {
        Document document = SampleDocument();
        List<DocumentChange> changes = [];
        document.Changed += changes.Add;

        using (document.BeginBatch())
        {
            document.Set("/site/title", JsonNode.Parse("\"A\""));
            document.Set("/site/tagline", JsonNode.Parse("\"B\""));
            Assert.Empty(changes);
        }

        Assert.Equal(2, changes.Count);
    }

    [Fact]
    public void Batch_FlushesChangesInOrder()
    {
        Document document = SampleDocument();
        List<DocumentChange> changes = [];
        document.Changed += changes.Add;

        using (document.BeginBatch())
        {
            document.Set("/site/title", JsonNode.Parse("\"A\""));
            document.Insert("/items/-", JsonNode.Parse("\"third\""));
        }

        Assert.Equal("/site/title", changes[0].Pointer);
        Assert.Equal(ChangeKind.Set, changes[0].Kind);
        Assert.Equal("/items", changes[1].Pointer);
        Assert.Equal(ChangeKind.Insert, changes[1].Kind);
    }

    [Fact]
    public void Batch_ChangedHandlerSeesTheWholeEdit()
    {
        // No listener may observe a half finished compound edit.
        Document document = SampleDocument();
        List<string?> seen = [];
        document.Changed += _ => seen.Add(document.Root["site"]?["tagline"]?.GetValue<string>());

        using (document.BeginBatch())
        {
            document.Set("/site/title", JsonNode.Parse("\"A\""));
            document.Set("/site/tagline", JsonNode.Parse("\"B\""));
        }

        Assert.Equal(new[] { "B", "B" }, seen);
    }

    [Fact]
    public void Batch_Undo_FiresOneChangePerRecordInReverseOrder()
    {
        Document document = SampleDocument();
        using (document.BeginBatch())
        {
            document.Set("/site/title", JsonNode.Parse("\"A\""));
            document.Set("/site/tagline", JsonNode.Parse("\"B\""));
        }

        List<DocumentChange> changes = [];
        document.Changed += changes.Add;
        document.Undo();

        Assert.Equal(2, changes.Count);
        Assert.Equal("/site/tagline", changes[0].Pointer);
        Assert.Equal("/site/title", changes[1].Pointer);
        Assert.Equal(ChangeKind.Undo, changes[0].Kind);
        Assert.Equal(ChangeKind.Undo, changes[1].Kind);
    }

    [Fact]
    public void Batch_Redo_FiresOneChangePerRecordInForwardOrder()
    {
        Document document = SampleDocument();
        using (document.BeginBatch())
        {
            document.Set("/site/title", JsonNode.Parse("\"A\""));
            document.Set("/site/tagline", JsonNode.Parse("\"B\""));
        }

        document.Undo();
        List<DocumentChange> changes = [];
        document.Changed += changes.Add;
        document.Redo();

        Assert.Equal(2, changes.Count);
        Assert.Equal("/site/title", changes[0].Pointer);
        Assert.Equal("/site/tagline", changes[1].Pointer);
        Assert.Equal(ChangeKind.Redo, changes[0].Kind);
    }

    [Fact]
    public void Batch_UndoHandlerSeesTheWholeRevert()
    {
        Document document = SampleDocument();
        using (document.BeginBatch())
        {
            document.Set("/site/title", JsonNode.Parse("\"A\""));
            document.Set("/site/tagline", JsonNode.Parse("\"B\""));
        }

        List<string?> seen = [];
        document.Changed += _ => seen.Add(document.Root["site"]?["title"]?.GetValue<string>());
        document.Undo();

        Assert.Equal(new[] { "Hello", "Hello" }, seen);
    }

    // --- Guards ---

    [Fact]
    public void Undo_InsideABatch_Throws()
    {
        Document document = SampleDocument();
        using (document.BeginBatch())
        {
            document.Set("/site/title", JsonNode.Parse("\"A\""));
            Assert.Throws<InvalidOperationException>(document.Undo);
        }
    }

    [Fact]
    public void Redo_InsideABatch_Throws()
    {
        Document document = SampleDocument();
        document.Set("/site/title", JsonNode.Parse("\"A\""));
        document.Undo();
        using (document.BeginBatch())
        {
            Assert.Throws<InvalidOperationException>(document.Redo);
        }
    }

    // --- Dirty flag ---

    [Fact]
    public void Batch_MarksDocumentDirty()
    {
        Document document = SampleDocument();
        Assert.False(document.IsDirty);

        using (document.BeginBatch())
        {
            document.Set("/site/title", JsonNode.Parse("\"A\""));
            document.Set("/site/tagline", JsonNode.Parse("\"B\""));
        }

        Assert.True(document.IsDirty);
        document.Undo();
        Assert.False(document.IsDirty);
    }
}
