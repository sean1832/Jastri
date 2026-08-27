using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Test;

public class DocumentTargetTests
{
    private const string DataJson = """
        { "title": "Hello", "count": 3 }
        """;

    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "title": { "type": "string", "title": "Site title" },
            "count": { "type": "integer" }
          }
        }
        """;

    private static Document SampleDocument()
    {
        return Document.Parse(DataJson, SchemaJson);
    }

    private static string[] ChildKeys(Document document)
    {
        string[] keys = new string[document.Schema.Children.Count];
        for (int index = 0; index < keys.Length; index++)
        {
            keys[index] = document.Schema.Children[index].Key;
        }
        return keys;
    }

    // --- Set ---

    [Fact]
    public void Set_SchemaTarget_ChangesTheParsedSchema()
    {
        Document document = SampleDocument();
        document.Set("/properties/title/title", JsonNode.Parse("\"Headline\""), EditTarget.Schema);
        Assert.Equal("Headline", document.Schema.Children[0].Label);
    }

    [Fact]
    public void Set_SchemaTarget_LeavesTheDataAlone()
    {
        Document document = SampleDocument();
        document.Set("/properties/title/title", JsonNode.Parse("\"Headline\""), EditTarget.Schema);
        Assert.True(JsonNode.DeepEquals(document.Root, JsonNode.Parse(DataJson)));
    }

    [Fact]
    public void Set_DataTarget_LeavesTheSchemaAlone()
    {
        Document document = SampleDocument();
        document.Set("/title", JsonNode.Parse("\"Bye\""));
        Assert.Equal("Site title", document.Schema.Children[0].Label);
    }

    [Fact]
    public void Set_SchemaTarget_PointerIsReadAgainstTheSchema()
    {
        // "/title" is a data key and a schema keyword. The target decides which tree is read.
        Document document = SampleDocument();
        Assert.Throws<ArgumentException>(() => document.Set("/count", JsonNode.Parse("1"), EditTarget.Schema));
    }

    // --- Insert, Remove, Move ---

    [Fact]
    public void Insert_SchemaTarget_AddsAField()
    {
        Document document = SampleDocument();
        document.Insert("/properties/slug", JsonNode.Parse("""{ "type": "string" }"""), EditTarget.Schema);
        Assert.Equal(new[] { "title", "count", "slug" }, ChildKeys(document));
    }

    [Fact]
    public void Remove_SchemaTarget_DropsAField()
    {
        Document document = SampleDocument();
        document.Remove("/properties/count", EditTarget.Schema);
        Assert.Equal(new[] { "title" }, ChildKeys(document));
    }

    [Fact]
    public void Move_SchemaTarget_ReordersFields()
    {
        Document document = SampleDocument();
        document.Move("/properties/title", "/properties/count", EditTarget.Schema);
        Assert.Equal(new[] { "count", "title" }, ChildKeys(document));
    }

    // --- Cache ---

    [Fact]
    public void Schema_StaysCachedWhileOnlyDataChanges()
    {
        Document document = SampleDocument();
        FieldSchema first = document.Schema;
        document.Set("/title", JsonNode.Parse("\"Bye\""));
        Assert.Same(first, document.Schema);
    }

    [Fact]
    public void Schema_RebuildsAfterASchemaEdit()
    {
        Document document = SampleDocument();
        FieldSchema first = document.Schema;
        document.Set("/properties/title/title", JsonNode.Parse("\"Headline\""), EditTarget.Schema);
        Assert.NotSame(first, document.Schema);
    }

    [Fact]
    public void Schema_RebuildsAfterUndoingASchemaEdit()
    {
        Document document = SampleDocument();
        document.Set("/properties/title/title", JsonNode.Parse("\"Headline\""), EditTarget.Schema);
        FieldSchema edited = document.Schema;
        document.Undo();
        Assert.NotSame(edited, document.Schema);
        Assert.Equal("Site title", document.Schema.Children[0].Label);
    }

    // --- Inferred schema ---

    [Fact]
    public void SchemaEdit_WithoutASuppliedSchema_EditsTheGuess()
    {
        // No schema was given, so the first schema edit works on the inferred one.
        // The guess carries no title keyword, so this adds it rather than replacing it.
        Document document = Document.Parse(DataJson);
        document.Insert("/properties/title/title", JsonNode.Parse("\"Headline\""), EditTarget.Schema);
        Assert.Equal("Headline", document.Schema.Children[0].Label);
        Assert.Equal(FieldKind.Integer, document.Schema.Children[1].Kind);
    }

    // --- Undo and redo ---

    [Fact]
    public void Undo_SchemaInsert_RemovesTheField()
    {
        Document document = SampleDocument();
        document.Insert("/properties/slug", JsonNode.Parse("""{ "type": "string" }"""), EditTarget.Schema);
        document.Undo();
        Assert.Equal(new[] { "title", "count" }, ChildKeys(document));
    }

    [Fact]
    public void Redo_SchemaInsert_AddsTheFieldAgain()
    {
        Document document = SampleDocument();
        document.Insert("/properties/slug", JsonNode.Parse("""{ "type": "string" }"""), EditTarget.Schema);
        document.Undo();
        document.Redo();
        Assert.Equal(new[] { "title", "count", "slug" }, ChildKeys(document));
    }

    [Fact]
    public void SchemaEdit_MakesTheDocumentDirty()
    {
        Document document = SampleDocument();
        Assert.False(document.IsDirty);
        document.Set("/properties/title/title", JsonNode.Parse("\"Headline\""), EditTarget.Schema);
        Assert.True(document.IsDirty);
    }

    // --- Changed ---

    [Fact]
    public void Changed_ReportsTheTarget()
    {
        Document document = SampleDocument();
        List<DocumentChange> changes = [];
        document.Changed += changes.Add;

        document.Set("/title", JsonNode.Parse("\"Bye\""));
        document.Set("/properties/title/title", JsonNode.Parse("\"Headline\""), EditTarget.Schema);

        Assert.Equal(EditTarget.Data, changes[0].Target);
        Assert.Equal(EditTarget.Schema, changes[1].Target);
    }

    [Fact]
    public void Changed_Undo_ReportsTheTargetOfTheRecord()
    {
        Document document = SampleDocument();
        document.Set("/properties/title/title", JsonNode.Parse("\"Headline\""), EditTarget.Schema);
        List<DocumentChange> changes = [];
        document.Changed += changes.Add;
        document.Undo();
        Assert.Single(changes);
        Assert.Equal(EditTarget.Schema, changes[0].Target);
    }

    // --- The add a field case ---

    [Fact]
    public void AddField_SchemaAndData_UndoesAsOneStep()
    {
        Document document = SampleDocument();
        using (document.BeginBatch())
        {
            document.Insert("/properties/slug", JsonNode.Parse("""{ "type": "string" }"""), EditTarget.Schema);
            document.Insert("/slug", JsonNode.Parse("\"\""));
        }

        Assert.Equal(new[] { "title", "count", "slug" }, ChildKeys(document));
        Assert.True(((JsonObject)document.Root).ContainsKey("slug"));

        document.Undo();
        Assert.Equal(new[] { "title", "count" }, ChildKeys(document));
        Assert.False(((JsonObject)document.Root).ContainsKey("slug"));
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void RenameKey_SchemaAndData_UndoesAsOneStep()
    {
        // Rename count to level: add the new key, put it back in place, drop the old one.
        Document document = SampleDocument();
        using (document.BeginBatch())
        {
            document.Insert("/properties/level", JsonNode.Parse("""{ "type": "integer" }"""), EditTarget.Schema);
            document.Remove("/properties/count", EditTarget.Schema);
            document.Insert("/level", JsonNode.Parse("3"));
            document.Remove("/count");
        }

        Assert.Equal(new[] { "title", "level" }, ChildKeys(document));
        Assert.Equal(3, document.Root["level"]?.GetValue<int>());

        document.Undo();
        Assert.Equal(new[] { "title", "count" }, ChildKeys(document));
        Assert.True(JsonNode.DeepEquals(document.Root, JsonNode.Parse(DataJson)));
    }
}
