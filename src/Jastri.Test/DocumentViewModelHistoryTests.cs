using System.ComponentModel;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class DocumentViewModelHistoryTests : IDisposable
{
    private const string DataJson = """
        { "title": "Hello", "count": 3 }
        """;

    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "title": { "type": "string", "title": "Title" },
            "count": { "type": "integer", "title": "Count" }
          }
        }
        """;

    private readonly string _directory;

    public DocumentViewModelHistoryTests()
    {
        _directory = Path.Combine(Path.GetTempPath(), "JastriTests-" + Path.GetRandomFileName());
        Directory.CreateDirectory(_directory);
    }

    public void Dispose()
    {
        Directory.Delete(_directory, recursive: true);
    }

    private static DocumentViewModel Sample(out Document document)
    {
        document = Document.Parse(DataJson, SchemaJson);
        return new DocumentViewModel(document);
    }

    private static List<string> Watch(DocumentViewModel form)
    {
        List<string> names = [];
        form.PropertyChanged += OnPropertyChanged;
        return names;

        void OnPropertyChanged(object? sender, PropertyChangedEventArgs e)
        {
            if (e.PropertyName is not null)
                names.Add(e.PropertyName);
        }
    }

    // ---------------- Flags ----------------

    [Fact]
    public void New_ADocument_IsClean()
    {
        using DocumentViewModel form = Sample(out _);

        Assert.False(form.IsDirty);
        Assert.False(form.CanUndo);
        Assert.False(form.CanRedo);
    }

    [Fact]
    public void AnEdit_MakesTheDocumentDirty()
    {
        using DocumentViewModel form = Sample(out Document document);

        document.Set("/title", "Bye");

        Assert.True(form.IsDirty);
        Assert.True(form.CanUndo);
        Assert.False(form.CanRedo);
    }

    [Fact]
    public void AnEdit_RaisesTheHistoryFlags()
    {
        using DocumentViewModel form = Sample(out Document document);
        List<string> raised = Watch(form);

        document.Set("/title", "Bye");

        Assert.Contains(nameof(form.IsDirty), raised);
        Assert.Contains(nameof(form.CanUndo), raised);
        Assert.Contains(nameof(form.CanRedo), raised);
    }

    // ---------------- Undo and redo ----------------

    [Fact]
    public void Undo_TakesTheEditBack()
    {
        using DocumentViewModel form = Sample(out Document document);
        document.Set("/title", "Bye");

        form.Undo();

        Assert.Equal("Hello", ((StringFieldViewModel)form.Fields[0]).Value);
        Assert.False(form.CanUndo);
        Assert.True(form.CanRedo);
    }

    [Fact]
    public void Redo_PutsTheEditBack()
    {
        using DocumentViewModel form = Sample(out Document document);
        document.Set("/title", "Bye");
        form.Undo();

        form.Redo();

        Assert.Equal("Bye", ((StringFieldViewModel)form.Fields[0]).Value);
        Assert.True(form.CanUndo);
        Assert.False(form.CanRedo);
    }

    [Fact]
    public void Undo_BackToTheSavedState_IsCleanAgain()
    {
        using DocumentViewModel form = Sample(out Document document);
        document.Set("/title", "Bye");

        form.Undo();

        Assert.False(form.IsDirty);
    }

    // ---------------- Saving ----------------

    [Fact]
    public void New_ADocumentWithNoFile_IsUntitled()
    {
        using DocumentViewModel form = Sample(out _);

        Assert.Null(form.FilePath);
        Assert.Equal("Untitled", form.FileName);
        Assert.Equal("Untitled", form.LeafLabel);
    }

    [Fact]
    public void Save_WithNoFilePath_Throws()
    {
        using DocumentViewModel form = Sample(out _);

        Assert.Throws<InvalidOperationException>(() => form.Save());
    }

    [Fact]
    public void SaveAs_FollowsTheNewFile()
    {
        using DocumentViewModel form = Sample(out Document document);
        document.Set("/title", "Bye");
        string path = Path.Combine(_directory, "content.json");

        form.SaveAs(path);

        Assert.Equal(path, form.FilePath);
        Assert.Equal("content.json", form.FileName);
        Assert.False(form.IsDirty);
    }

    [Fact]
    public void SaveAs_RenamesTheHeading()
    {
        using DocumentViewModel form = Sample(out _);
        List<string> raised = Watch(form);

        form.SaveAs(Path.Combine(_directory, "content.json"));

        Assert.Equal("content.json", form.LeafLabel);
        Assert.Contains(nameof(form.FileName), raised);
        Assert.Contains(nameof(form.IsDirty), raised);
    }

    [Fact]
    public void SaveAs_ThenAnEdit_IsDirtyAgain()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.SaveAs(Path.Combine(_directory, "content.json"));

        document.Set("/title", "Bye");

        Assert.True(form.IsDirty);
    }

    [Fact]
    public void Save_AfterSaveAs_UsesTheSamePath()
    {
        using DocumentViewModel form = Sample(out Document document);
        string path = Path.Combine(_directory, "content.json");
        form.SaveAs(path);
        document.Set("/title", "Bye");

        form.Save();

        Assert.False(form.IsDirty);
        Assert.Contains("Bye", File.ReadAllText(path));
    }
}
