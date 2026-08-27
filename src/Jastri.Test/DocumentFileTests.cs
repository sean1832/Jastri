using System.Text.Json;
using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Test;

public sealed class DocumentFileTests : IDisposable
{
    private readonly string _directory;

    public DocumentFileTests()
    {
        _directory = Path.Combine(Path.GetTempPath(), "JastriTests-" + Path.GetRandomFileName());
        Directory.CreateDirectory(_directory);
    }

    public void Dispose()
    {
        Directory.Delete(_directory, recursive: true);
    }

    private string WriteFile(string name, string content)
    {
        string path = Path.Combine(_directory, name);
        File.WriteAllText(path, content);
        return path;
    }

    // --- Open ---

    [Fact]
    public void Open_ReadsFile_AndSetsFilePath()
    {
        string path = WriteFile("content.json", """{ "title": "Hello" }""");
        Document document = Document.Open(path);
        Assert.Equal("Hello", document.Root["title"]?.GetValue<string>());
        Assert.Equal(path, document.FilePath);
    }

    [Fact]
    public void Open_MissingFile_Throws()
    {
        string path = Path.Combine(_directory, "missing.json");
        Assert.Throws<FileNotFoundException>(() => Document.Open(path));
    }

    [Fact]
    public void Open_InvalidJson_Throws()
    {
        string path = WriteFile("broken.json", "{ not json");
        // ThrowsAny: the runtime throws the internal subclass JsonReaderException.
        Assert.ThrowsAny<JsonException>(() => Document.Open(path));
    }

    [Fact]
    public void Parse_HasNoFilePath()
    {
        Document document = Document.Parse("""{ "a": 1 }""");
        Assert.Null(document.FilePath);
    }

    // --- Save ---

    [Fact]
    public void Save_WithoutPath_Throws()
    {
        Document document = Document.Parse("""{ "a": 1 }""");
        Assert.Throws<InvalidOperationException>(() => document.Save());
    }

    [Fact]
    public void Save_WritesEditsToDisk()
    {
        string path = WriteFile("content.json", """{ "title": "Hello" }""");
        Document document = Document.Open(path);
        document.Set("/title", JsonNode.Parse("\"Bye\""));
        document.Save();

        JsonNode? reloaded = JsonNode.Parse(File.ReadAllText(path));
        Assert.Equal("Bye", reloaded?["title"]?.GetValue<string>());
    }

    [Fact]
    public void Save_LeavesNoTempFile()
    {
        string path = WriteFile("content.json", """{ "title": "Hello" }""");
        Document document = Document.Open(path);
        document.Save();
        Assert.True(File.Exists(path));
        Assert.Single(Directory.GetFiles(_directory));
    }

    [Fact]
    public void SaveAs_SetsFilePath_AndWrites()
    {
        Document document = Document.Parse("""{ "a": 1 }""");
        string path = Path.Combine(_directory, "new.json");
        document.SaveAs(path);
        Assert.Equal(path, document.FilePath);
        Assert.True(JsonNode.DeepEquals(document.Root, JsonNode.Parse(File.ReadAllText(path))));
    }

    [Fact]
    public void SaveAs_DefaultFormat_IsIndented()
    {
        Document document = Document.Parse("""{ "a": 1, "b": { "c": 2 } }""");
        string path = Path.Combine(_directory, "indented.json");
        document.SaveAs(path);
        string saved = File.ReadAllText(path).TrimEnd();
        Assert.Contains('\n', saved);
    }

    [Fact]
    public void SaveAs_Compact_WritesOneLine()
    {
        Document document = Document.Parse("""{ "a": 1, "b": { "c": 2 } }""");
        string path = Path.Combine(_directory, "compact.json");
        document.SaveAs(path, JsonFormat.Compact);
        string saved = File.ReadAllText(path).TrimEnd();
        Assert.DoesNotContain('\n', saved);
        Assert.True(JsonNode.DeepEquals(document.Root, JsonNode.Parse(saved)));
    }

    [Fact]
    public void Save_PreservesUntouchedNumberForm()
    {
        // The architecture promises: numbers nobody edits round trip exactly.
        string path = WriteFile("content.json", """{ "plain": 1.0, "exponent": 1e3, "title": "Hello" }""");
        Document document = Document.Open(path);
        document.Set("/title", JsonNode.Parse("\"Bye\""));
        document.Save();

        string saved = File.ReadAllText(path);
        Assert.Contains("1.0", saved);
        Assert.Contains("1e3", saved);
    }

    [Fact]
    public void Save_PreservesKeyOrder()
    {
        string path = WriteFile("content.json", """{ "zebra": 1, "apple": 2 }""");
        Document document = Document.Open(path);
        document.Save();

        string saved = File.ReadAllText(path);
        Assert.True(saved.IndexOf("zebra") < saved.IndexOf("apple"));
    }

    // --- Schema sidecar ---

    [Fact]
    public void Save_SchemaNotEdited_WritesNoSidecar()
    {
        string path = WriteFile("content.json", """{ "title": "Hello" }""");
        Document document = Document.Open(path);
        document.Set("/title", JsonNode.Parse("\"Bye\""));
        document.Save();
        Assert.False(File.Exists(Path.Combine(_directory, "content.schema.json")));
    }

    [Fact]
    public void Save_SchemaEdited_WritesSidecar()
    {
        string path = WriteFile("content.json", """{ "title": "Hello" }""");
        WriteFile("content.schema.json", """
            {
              "type": "object",
              "properties": { "title": { "type": "string", "title": "Site title" } }
            }
            """);
        Document document = Document.Open(path);
        document.Set("/properties/title/title", JsonNode.Parse("\"Headline\""), EditTarget.Schema);
        document.Save();

        JsonNode? saved = JsonNode.Parse(File.ReadAllText(Path.Combine(_directory, "content.schema.json")));
        Assert.Equal("Headline", saved?["properties"]?["title"]?["title"]?.GetValue<string>());
    }

    [Fact]
    public void Save_SchemaEdited_SurvivesReopen()
    {
        string path = WriteFile("content.json", """{ "title": "Hello" }""");
        Document document = Document.Open(path);
        document.Insert("/properties/title/title", JsonNode.Parse("\"Headline\""), EditTarget.Schema);
        document.Save();

        Assert.Equal("Headline", Document.Open(path).Schema.Children[0].Label);
    }

    [Fact]
    public void Save_InferredSchemaEdited_WritesTheGuessToDisk()
    {
        // No sidecar existed. The first schema edit bakes the guess, and save keeps it.
        string path = WriteFile("content.json", """{ "title": "Hello", "count": 3 }""");
        Document document = Document.Open(path);
        document.Insert("/properties/title/title", JsonNode.Parse("\"Headline\""), EditTarget.Schema);
        document.Save();

        JsonNode? saved = JsonNode.Parse(File.ReadAllText(Path.Combine(_directory, "content.schema.json")));
        Assert.Equal("integer", saved?["properties"]?["count"]?["type"]?.GetValue<string>());
    }

    [Fact]
    public void SaveAs_SchemaEdited_WritesSidecarBesideTheNewFile()
    {
        Document document = Document.Parse("""{ "title": "Hello" }""");
        document.Insert("/properties/title/title", JsonNode.Parse("\"Headline\""), EditTarget.Schema);
        document.SaveAs(Path.Combine(_directory, "moved.json"));

        Assert.True(File.Exists(Path.Combine(_directory, "moved.schema.json")));
    }

    [Fact]
    public void Save_SchemaEdited_LeavesNoTempFile()
    {
        Document document = Document.Parse("""{ "title": "Hello" }""");
        document.Insert("/properties/title/title", JsonNode.Parse("\"Headline\""), EditTarget.Schema);
        document.SaveAs(Path.Combine(_directory, "a.json"));
        Assert.Equal(2, Directory.GetFiles(_directory).Length);
    }

    [Fact]
    public void Save_TwiceAfterOneSchemaEdit_WritesTheSidecarOnce()
    {
        Document document = Document.Parse("""{ "title": "Hello" }""");
        document.Insert("/properties/title/title", JsonNode.Parse("\"Headline\""), EditTarget.Schema);
        string path = Path.Combine(_directory, "a.json");
        document.SaveAs(path);

        File.Delete(Path.Combine(_directory, "a.schema.json"));
        document.Save();
        Assert.False(File.Exists(Path.Combine(_directory, "a.schema.json")));
    }

    // --- IsDirty ---

    [Fact]
    public void FreshDocument_IsNotDirty()
    {
        string path = WriteFile("content.json", """{ "title": "Hello" }""");
        Assert.False(Document.Open(path).IsDirty);
        Assert.False(Document.Parse("""{ "a": 1 }""").IsDirty);
    }

    [Fact]
    public void Set_MakesDirty()
    {
        Document document = Document.Parse("""{ "a": 1 }""");
        document.Set("/a", JsonNode.Parse("2"));
        Assert.True(document.IsDirty);
    }

    [Fact]
    public void Save_ClearsDirty()
    {
        Document document = Document.Parse("""{ "a": 1 }""");
        document.Set("/a", JsonNode.Parse("2"));
        document.SaveAs(Path.Combine(_directory, "a.json"));
        Assert.False(document.IsDirty);
    }

    [Fact]
    public void Undo_BackToSavedPoint_ClearsDirty()
    {
        Document document = Document.Parse("""{ "a": 1 }""");
        document.Set("/a", JsonNode.Parse("2"));
        document.SaveAs(Path.Combine(_directory, "a.json"));
        document.Set("/a", JsonNode.Parse("3"));
        Assert.True(document.IsDirty);
        document.Undo();
        Assert.False(document.IsDirty);
    }

    [Fact]
    public void Undo_PastSavedPoint_MakesDirty_RedoClearsIt()
    {
        Document document = Document.Parse("""{ "a": 1 }""");
        document.Set("/a", JsonNode.Parse("2"));
        document.SaveAs(Path.Combine(_directory, "a.json"));
        document.Undo();
        Assert.True(document.IsDirty);
        document.Redo();
        Assert.False(document.IsDirty);
    }

    [Fact]
    public void Undo_ToEmptyLog_MatchesUnsavedStart()
    {
        // Never saved: the empty log is the reference state.
        Document document = Document.Parse("""{ "a": 1 }""");
        document.Set("/a", JsonNode.Parse("2"));
        document.Undo();
        Assert.False(document.IsDirty);
    }
}
