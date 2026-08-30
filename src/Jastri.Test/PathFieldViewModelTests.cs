using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

// Decoding a picture needs a running Avalonia platform, which a plain test run does not have.
// So these tests cover the path work only, never a successful decode.
public sealed class PathFieldViewModelTests : IDisposable
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "hero": { "type": "string", "title": "Hero", "x-widget": "path" },
            "manual": { "type": "string", "title": "Manual", "x-widget": "path" }
          }
        }
        """;

    private readonly string _directory;

    public PathFieldViewModelTests()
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

    private PathFieldViewModel Field(string key, string dataJson, bool saved, out Document document)
    {
        document = Document.Parse(dataJson, SchemaJson);
        if (saved)
            document.SaveAs(Path.Combine(_directory, "content.json"));

        foreach (FieldSchema child in document.Schema.Children)
        {
            if (child.Key == key)
                return new PathFieldViewModel(document, child, "/" + key);
        }
        throw new ArgumentException($"No such key: {key}", nameof(key));
    }

    private static string Stored(Document document, string key)
    {
        return document.Root[key]?.GetValue<string>() ?? "";
    }

    // --- Reading and writing text ---

    [Fact]
    public void Text_Get_ReadsTheDocument()
    {
        PathFieldViewModel field = Field("hero", """{ "hero": "images/hero.png" }""", saved: false, out Document _);
        Assert.Equal("images/hero.png", field.Text);
    }

    [Fact]
    public void Text_MissingKey_ReadsEmpty()
    {
        PathFieldViewModel field = Field("hero", """{ }""", saved: false, out Document _);
        Assert.Equal("", field.Text);
    }

    [Fact]
    public void Text_NotText_ReadsEmpty()
    {
        PathFieldViewModel field = Field("hero", """{ "hero": 5 }""", saved: false, out Document _);
        Assert.Equal("", field.Text);
    }

    [Fact]
    public void Text_Backslashes_AreStoredAsForwardSlashes()
    {
        PathFieldViewModel field = Field("hero", """{ "hero": "" }""", saved: false, out Document document);
        field.Text = @"images\hero.png";
        Assert.Equal("images/hero.png", Stored(document, "hero"));
    }

    [Fact]
    public void Text_Spaces_AreTrimmed()
    {
        PathFieldViewModel field = Field("hero", """{ "hero": "" }""", saved: false, out Document document);
        field.Text = "  images/hero.png  ";
        Assert.Equal("images/hero.png", Stored(document, "hero"));
    }

    [Fact]
    public void Text_SetTheSamePath_WritesNothing()
    {
        PathFieldViewModel field = Field("hero", """{ "hero": "images/hero.png" }""", saved: false, out Document document);
        field.Text = "images/hero.png";
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void Text_SetOnAMissingKey_AddsTheKey()
    {
        PathFieldViewModel field = Field("hero", """{ }""", saved: false, out Document document);
        field.Text = "images/hero.png";
        Assert.Equal("images/hero.png", Stored(document, "hero"));
    }

    // --- Errors ---

    [Fact]
    public void PathError_NothingChosen_IsNone()
    {
        PathFieldViewModel field = Field("hero", """{ "hero": "" }""", saved: false, out Document _);
        Assert.False(field.HasPathError);
    }

    [Fact]
    public void PathError_RelativePathWithNoSavedFile_AsksToSaveFirst()
    {
        PathFieldViewModel field = Field("hero", """{ "hero": "images/hero.png" }""", saved: false, out Document _);
        Assert.True(field.HasPathError);
        Assert.Equal("Save the document first, so a relative path has a folder to start from.", field.PathError);
    }

    [Fact]
    public void PathError_FileIsNotThere_SaysSo()
    {
        PathFieldViewModel field = Field("hero", """{ "hero": "images/hero.png" }""", saved: true, out Document _);
        Assert.Equal("File not found.", field.PathError);
    }

    [Fact]
    public void PathError_ARealFileTheExtensionCallsPlain_IsNone()
    {
        WriteFile("manual.pdf", "not really a pdf");
        PathFieldViewModel field = Field("manual", """{ "manual": "manual.pdf" }""", saved: true, out Document _);
        Assert.False(field.HasPathError);
        Assert.False(field.HasImage);   // a .pdf is a plain path
    }

    [Fact]
    public void PathError_ATextFile_IsNoneAndShowsNoPicture()
    {
        WriteFile("notes.txt", "this is not a picture");
        PathFieldViewModel field = Field("hero", """{ "hero": "notes.txt" }""", saved: true, out Document _);
        Assert.False(field.HasPathError);
        Assert.False(field.HasImage);
    }

    [Fact]
    public void PathError_AnImageExtensionThatWillNotDecode_SaysItCannotBeShown()
    {
        WriteFile("broken.png", "this is not a picture");
        PathFieldViewModel field = Field("hero", """{ "hero": "broken.png" }""", saved: true, out Document _);
        Assert.Equal("Not an image we can show.", field.PathError);
        Assert.False(field.HasImage);
    }

    [Fact]
    public void PathError_AnImageExtensionInCapitals_IsStillTreatedAsAPicture()
    {
        WriteFile("BROKEN.PNG", "this is not a picture");
        PathFieldViewModel field = Field("hero", """{ "hero": "BROKEN.PNG" }""", saved: true, out Document _);
        Assert.Equal("Not an image we can show.", field.PathError);
    }

    [Fact]
    public void PathError_GoodPathAfterBad_ClearsTheMessage()
    {
        WriteFile("manual.pdf", "not really a pdf");
        PathFieldViewModel field = Field("manual", """{ "manual": "gone.pdf" }""", saved: true, out Document _);
        Assert.True(field.HasPathError);

        field.Text = "manual.pdf";
        field.RefreshValue();

        Assert.False(field.HasPathError);
    }

    // --- Picking a file ---

    [Fact]
    public void SetPickedFile_InTheDocumentFolder_StoresARelativePath()
    {
        PathFieldViewModel field = Field("hero", """{ "hero": "" }""", saved: true, out Document document);
        field.SetPickedFile(Path.Combine(_directory, "images", "hero.png"));
        Assert.Equal("images/hero.png", Stored(document, "hero"));
    }

    [Fact]
    public void SetPickedFile_BesideTheDocumentFolder_StepsUp()
    {
        PathFieldViewModel field = Field("hero", """{ "hero": "" }""", saved: true, out Document document);
        string parent = Path.GetDirectoryName(_directory)!;
        field.SetPickedFile(Path.Combine(parent, "hero.png"));
        Assert.Equal("../hero.png", Stored(document, "hero"));
    }

    [Fact]
    public void SetPickedFile_WithNoSavedFile_StoresTheWholePath()
    {
        PathFieldViewModel field = Field("hero", """{ "hero": "" }""", saved: false, out Document document);
        string picked = Path.Combine(_directory, "hero.png");
        field.SetPickedFile(picked);
        Assert.Equal(picked.Replace('\\', '/'), Stored(document, "hero"));
    }

    // --- The dialog start folder ---

    [Fact]
    public void StartFolder_NothingToGoOn_IsNull()
    {
        PathFieldViewModel field = Field("hero", """{ "hero": "" }""", saved: false, out Document _);
        Assert.Null(field.StartFolder);
    }

    [Fact]
    public void StartFolder_SavedDocument_IsTheDocumentFolder()
    {
        PathFieldViewModel field = Field("hero", """{ "hero": "" }""", saved: true, out Document _);
        Assert.Equal(_directory, field.StartFolder);
    }

    [Fact]
    public void StartFolder_FileIsThere_IsTheFileFolder()
    {
        Directory.CreateDirectory(Path.Combine(_directory, "images"));
        WriteFile(Path.Combine("images", "hero.png"), "x");
        PathFieldViewModel field = Field("hero", """{ "hero": "images/hero.png" }""", saved: true, out Document _);
        Assert.Equal(Path.Combine(_directory, "images"), field.StartFolder);
    }

    // --- Refresh ---

    [Fact]
    public void RefreshValue_Always_RaisesTheText()
    {
        PathFieldViewModel field = Field("hero", """{ "hero": "" }""", saved: false, out Document _);
        List<string?> names = [];
        field.PropertyChanged += (_, arguments) => names.Add(arguments.PropertyName);

        field.RefreshValue();

        Assert.Contains(nameof(PathFieldViewModel.Text), names);
    }

    [Fact]
    public void RefreshValue_AfterUndo_ReadsTheOldPath()
    {
        PathFieldViewModel field = Field("hero", """{ "hero": "images/hero.png" }""", saved: false, out Document document);
        field.Text = "images/other.png";
        document.Undo();
        Assert.Equal("images/hero.png", field.Text);
    }

    // --- Through the form ---

    [Fact]
    public void Form_ImageWidget_GetsThePathField()
    {
        Document document = Document.Parse("""{ "hero": "" }""", SchemaJson);
        using var form = new DocumentViewModel(document);
        Assert.IsType<PathFieldViewModel>(form.Fields[0]);
    }

    [Fact]
    public void Form_FileWidget_GetsThePathField()
    {
        Document document = Document.Parse("""{ "manual": "" }""", SchemaJson);
        using var form = new DocumentViewModel(document);
        Assert.IsType<PathFieldViewModel>(form.Fields[1]);
    }
}
