using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Test;

public class DocumentStructureTests
{
    private const string SampleJson = """
        {
          "site": { "title": "Hello" },
          "items": [ "a", "b", "c" ]
        }
        """;

    private static Document SampleDocument()
    {
        return Document.Parse(SampleJson);
    }

    private static string[] Items(Document document)
    {
        JsonArray items = (JsonArray)document.Root["items"]!;
        string[] result = new string[items.Count];
        for (int index = 0; index < items.Count; index++)
        {
            result[index] = items[index]!.GetValue<string>();
        }
        return result;
    }

    private static string[] RootKeys(Document document)
    {
        List<string> keys = [];
        foreach (KeyValuePair<string, JsonNode?> property in (JsonObject)document.Root)
        {
            keys.Add(property.Key);
        }
        return keys.ToArray();
    }

    private static Document PropertiesDocument()
    {
        return Document.Parse("""
            {
              "properties": {
                "title": { "type": "string" },
                "count": { "type": "integer" },
                "live": { "type": "boolean" }
              }
            }
            """);
    }

    private static string[] PropertyKeys(Document document)
    {
        List<string> keys = [];
        foreach (KeyValuePair<string, JsonNode?> property in (JsonObject)document.Root["properties"]!)
        {
            keys.Add(property.Key);
        }
        return keys.ToArray();
    }

    // --- Insert ---

    [Fact]
    public void Insert_NewObjectKey_AddsValue()
    {
        Document document = SampleDocument();
        document.Insert("/site/subtitle", JsonNode.Parse("\"World\""));
        Assert.Equal("World", document.Root["site"]?["subtitle"]?.GetValue<string>());
    }

    [Fact]
    public void Insert_ExistingKey_Throws()
    {
        // Replacing is Set's job. Insert only adds.
        Document document = SampleDocument();
        Assert.Throws<ArgumentException>(() => document.Insert("/site/title", JsonNode.Parse("\"x\"")));
    }

    [Fact]
    public void Insert_ArrayIndex_ShiftsRight()
    {
        Document document = SampleDocument();
        document.Insert("/items/1", JsonNode.Parse("\"x\""));
        Assert.Equal(new[] { "a", "x", "b", "c" }, Items(document));
    }

    [Fact]
    public void Insert_IndexEqualToCount_Appends()
    {
        Document document = SampleDocument();
        document.Insert("/items/3", JsonNode.Parse("\"x\""));
        Assert.Equal(new[] { "a", "b", "c", "x" }, Items(document));
    }

    [Fact]
    public void Insert_Dash_Appends()
    {
        // "-" means the end of the array. See RFC 6901 section 4.
        Document document = SampleDocument();
        document.Insert("/items/-", JsonNode.Parse("\"x\""));
        Assert.Equal(new[] { "a", "b", "c", "x" }, Items(document));
    }

    [Theory]
    [InlineData("")]               // the root
    [InlineData("/items/9")]       // index past count
    [InlineData("/nope/key")]      // parent missing
    [InlineData("/site/title/x")]  // parent is a scalar
    public void Insert_BadPointer_Throws(string pointer)
    {
        Document document = SampleDocument();
        Assert.Throws<ArgumentException>(() => document.Insert(pointer, JsonNode.Parse("1")));
    }

    [Fact]
    public void Insert_FiresChanged_WithContainerPointer()
    {
        Document document = SampleDocument();
        List<DocumentChange> changes = [];
        document.Changed += changes.Add;
        document.Insert("/items/1", JsonNode.Parse("\"x\""));
        Assert.Single(changes);
        Assert.Equal("/items", changes[0].Pointer);
        Assert.Equal(ChangeKind.Insert, changes[0].Kind);
    }

    [Fact]
    public void Insert_ClonesGivenValue()
    {
        Document document = SampleDocument();
        JsonNode value = JsonNode.Parse("""{ "x": 1 }""")!;
        document.Insert("/site/extra", value);
        value["x"] = JsonNode.Parse("2");
        Assert.Equal(1, document.Root["site"]?["extra"]?["x"]?.GetValue<int>());
    }

    [Fact]
    public void Insert_Undo_RemovesValue()
    {
        Document document = SampleDocument();
        document.Insert("/items/1", JsonNode.Parse("\"x\""));
        document.Undo();
        Assert.Equal(new[] { "a", "b", "c" }, Items(document));
    }

    // --- Remove ---

    [Fact]
    public void Remove_ObjectKey_RemovesIt()
    {
        Document document = SampleDocument();
        document.Remove("/site/title");
        Assert.False(((JsonObject)document.Root["site"]!).ContainsKey("title"));
    }

    [Fact]
    public void Remove_ArrayElement_ShiftsLeft()
    {
        Document document = SampleDocument();
        document.Remove("/items/1");
        Assert.Equal(new[] { "a", "c" }, Items(document));
    }

    [Theory]
    [InlineData("")]
    [InlineData("/missing")]
    [InlineData("/items/9")]
    public void Remove_BadPointer_Throws(string pointer)
    {
        Document document = SampleDocument();
        Assert.Throws<ArgumentException>(() => document.Remove(pointer));
    }

    [Fact]
    public void Remove_FiresChanged_WithContainerPointer()
    {
        Document document = SampleDocument();
        List<DocumentChange> changes = [];
        document.Changed += changes.Add;
        document.Remove("/items/1");
        Assert.Single(changes);
        Assert.Equal("/items", changes[0].Pointer);
        Assert.Equal(ChangeKind.Remove, changes[0].Kind);
    }

    [Fact]
    public void Remove_TopLevelKey_Undo_RestoresKeyOrder()
    {
        // Undo must put "site" back first, not last. This exercises
        // container restore at the root pointer "".
        Document document = SampleDocument();
        document.Remove("/site");
        document.Undo();
        Assert.Equal(new[] { "site", "items" }, RootKeys(document));
        Assert.Equal("Hello", document.Root["site"]?["title"]?.GetValue<string>());
    }

    [Fact]
    public void Remove_Redo_RemovesAgain()
    {
        Document document = SampleDocument();
        document.Remove("/items/0");
        document.Undo();
        document.Redo();
        Assert.Equal(new[] { "b", "c" }, Items(document));
    }

    // --- Move ---

    [Fact]
    public void Move_Forward_ReordersArray()
    {
        // The target index is the position after removal, per RFC 6902 move.
        Document document = SampleDocument();
        document.Move("/items/0", "/items/2");
        Assert.Equal(new[] { "b", "c", "a" }, Items(document));
    }

    [Fact]
    public void Move_Backward_ReordersArray()
    {
        Document document = SampleDocument();
        document.Move("/items/2", "/items/0");
        Assert.Equal(new[] { "c", "a", "b" }, Items(document));
    }

    [Fact]
    public void Move_ToDash_MovesToEnd()
    {
        Document document = SampleDocument();
        document.Move("/items/0", "/items/-");
        Assert.Equal(new[] { "b", "c", "a" }, Items(document));
    }

    [Fact]
    public void Move_SamePosition_DoesNothing()
    {
        Document document = SampleDocument();
        List<DocumentChange> changes = [];
        document.Changed += changes.Add;
        document.Move("/items/1", "/items/1");
        Assert.Empty(changes);
        Assert.False(document.CanUndo);
    }

    [Theory]
    [InlineData("/items/0", "/site/title")]           // different containers
    [InlineData("/site/title/x", "/site/title/y")]    // the parent is a scalar
    [InlineData("/items/9", "/items/0")]              // from out of range
    [InlineData("/items/0", "/items/9")]              // to out of range
    [InlineData("/site/missing", "/site/title")]      // from key not present
    [InlineData("/site/title", "/site/missing")]      // to key not present
    public void Move_BadPointers_Throw(string fromPointer, string toPointer)
    {
        Document document = SampleDocument();
        Assert.Throws<ArgumentException>(() => document.Move(fromPointer, toPointer));
    }

    [Fact]
    public void Move_FiresChanged_WithContainerPointer()
    {
        Document document = SampleDocument();
        List<DocumentChange> changes = [];
        document.Changed += changes.Add;
        document.Move("/items/0", "/items/2");
        Assert.Single(changes);
        Assert.Equal("/items", changes[0].Pointer);
        Assert.Equal(ChangeKind.Move, changes[0].Kind);
    }

    [Fact]
    public void Move_Undo_RestoresOrder()
    {
        Document document = SampleDocument();
        document.Move("/items/0", "/items/2");
        document.Undo();
        Assert.Equal(new[] { "a", "b", "c" }, Items(document));
    }

    // --- Move on object keys ---

    [Fact]
    public void Move_ObjectKey_Forward_ReordersKeys()
    {
        // The destination names the key that holds the slot now.
        Document document = PropertiesDocument();
        document.Move("/properties/title", "/properties/live");
        Assert.Equal(new[] { "count", "live", "title" }, PropertyKeys(document));
    }

    [Fact]
    public void Move_ObjectKey_Backward_ReordersKeys()
    {
        Document document = PropertiesDocument();
        document.Move("/properties/live", "/properties/title");
        Assert.Equal(new[] { "live", "title", "count" }, PropertyKeys(document));
    }

    [Fact]
    public void Move_ObjectKey_ToDash_MovesToEnd()
    {
        Document document = PropertiesDocument();
        document.Move("/properties/title", "/properties/-");
        Assert.Equal(new[] { "count", "live", "title" }, PropertyKeys(document));
    }

    [Fact]
    public void Move_ObjectKey_KeepsEveryValue()
    {
        Document document = PropertiesDocument();
        document.Move("/properties/title", "/properties/live");
        Assert.Equal("string", document.Root["properties"]?["title"]?["type"]?.GetValue<string>());
        Assert.Equal("integer", document.Root["properties"]?["count"]?["type"]?.GetValue<string>());
        Assert.Equal("boolean", document.Root["properties"]?["live"]?["type"]?.GetValue<string>());
    }

    [Fact]
    public void Move_ObjectKey_SamePosition_DoesNothing()
    {
        Document document = PropertiesDocument();
        List<DocumentChange> changes = [];
        document.Changed += changes.Add;
        document.Move("/properties/count", "/properties/count");
        Assert.Empty(changes);
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void Move_ObjectKey_FiresChanged_WithContainerPointer()
    {
        Document document = PropertiesDocument();
        List<DocumentChange> changes = [];
        document.Changed += changes.Add;
        document.Move("/properties/title", "/properties/live");
        Assert.Single(changes);
        Assert.Equal("/properties", changes[0].Pointer);
        Assert.Equal(ChangeKind.Move, changes[0].Kind);
    }

    [Fact]
    public void Move_ObjectKey_Undo_RestoresOrder()
    {
        Document document = PropertiesDocument();
        document.Move("/properties/title", "/properties/live");
        document.Undo();
        Assert.Equal(new[] { "title", "count", "live" }, PropertyKeys(document));
    }

    [Fact]
    public void Move_ObjectKey_Redo_ReappliesOrder()
    {
        Document document = PropertiesDocument();
        document.Move("/properties/title", "/properties/live");
        document.Undo();
        document.Redo();
        Assert.Equal(new[] { "count", "live", "title" }, PropertyKeys(document));
    }

    [Fact]
    public void Move_RootKey_ReordersTopLevel()
    {
        // The parent pointer is "", so this also covers the root container.
        Document document = SampleDocument();
        document.Move("/site", "/items");
        Assert.Equal(new[] { "items", "site" }, RootKeys(document));
    }

    [Fact]
    public void Move_ObjectKey_InsideABatch_UndoesWithTheRest()
    {
        // Adding a field then placing it is one step for the author.
        Document document = PropertiesDocument();
        using (document.BeginBatch())
        {
            document.Insert("/properties/slug", JsonNode.Parse("""{ "type": "string" }"""));
            document.Move("/properties/slug", "/properties/count");
        }

        Assert.Equal(new[] { "title", "slug", "count", "live" }, PropertyKeys(document));
        document.Undo();
        Assert.Equal(new[] { "title", "count", "live" }, PropertyKeys(document));
    }

    // --- All four mutators together ---

    [Fact]
    public void MixedEdits_UndoAll_RestoresOriginalDocument()
    {
        Document document = SampleDocument();
        document.Set("/site/title", JsonNode.Parse("\"Bye\""));
        document.Insert("/items/1", JsonNode.Parse("\"x\""));
        document.Remove("/site/title");
        document.Move("/items/0", "/items/-");

        document.Undo();
        document.Undo();
        document.Undo();
        document.Undo();

        Assert.True(JsonNode.DeepEquals(document.Root, JsonNode.Parse(SampleJson)));
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void MixedEdits_RedoAll_ReappliesEverything()
    {
        Document document = SampleDocument();
        document.Set("/site/title", JsonNode.Parse("\"Bye\""));
        document.Insert("/items/1", JsonNode.Parse("\"x\""));
        document.Remove("/site/title");
        document.Move("/items/0", "/items/-");
        JsonNode finalState = document.Root.DeepClone();

        document.Undo();
        document.Undo();
        document.Undo();
        document.Undo();
        document.Redo();
        document.Redo();
        document.Redo();
        document.Redo();

        Assert.True(JsonNode.DeepEquals(document.Root, finalState));
    }
}
