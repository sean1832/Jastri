using System.ComponentModel;
using Jastri.Desktop.ViewModels;

namespace Jastri.Test;

public class ShellViewModelTests : IDisposable
{
    private const string DataJson = """
        { "title": "Hello" }
        """;

    private readonly string _directory;

    public ShellViewModelTests()
    {
        _directory = Path.Combine(Path.GetTempPath(), "JastriTests-" + Path.GetRandomFileName());
        Directory.CreateDirectory(_directory);
    }

    public void Dispose()
    {
        Directory.Delete(_directory, recursive: true);
    }

    private string WriteFile(string name)
    {
        string path = Path.Combine(_directory, name);
        File.WriteAllText(path, DataJson);
        return path;
    }

    private static List<string> Watch(ShellViewModel shell)
    {
        List<string> names = [];
        shell.PropertyChanged += OnPropertyChanged;
        return names;

        void OnPropertyChanged(object? sender, PropertyChangedEventArgs e)
        {
            if (e.PropertyName is not null)
                names.Add(e.PropertyName);
        }
    }

    // ---------------- An empty shell ----------------

    [Fact]
    public void New_AShell_HasNoDocument()
    {
        using var shell = new ShellViewModel();

        Assert.Empty(shell.Documents);
        Assert.Null(shell.ActiveDocument);
        Assert.False(shell.HasDocument);
    }

    // ---------------- New tabs ----------------

    [Fact]
    public void NewDocument_AddsATabAndShowsIt()
    {
        using var shell = new ShellViewModel();

        DocumentViewModel form = shell.NewDocument();

        Assert.Single(shell.Documents);
        Assert.Same(form, shell.ActiveDocument);
        Assert.True(shell.HasDocument);
        Assert.Equal("Untitled", form.FileName);
    }

    [Fact]
    public void NewDocument_Twice_ShowsTheSecond()
    {
        using var shell = new ShellViewModel();
        shell.NewDocument();

        DocumentViewModel second = shell.NewDocument();

        Assert.Equal(2, shell.Documents.Count);
        Assert.Same(second, shell.ActiveDocument);
    }

    [Fact]
    public void NewDocument_RaisesTheShownFlags()
    {
        using var shell = new ShellViewModel();
        List<string> raised = Watch(shell);

        shell.NewDocument();

        Assert.Contains(nameof(shell.ActiveDocument), raised);
        Assert.Contains(nameof(shell.HasDocument), raised);
    }

    // ---------------- Opening files ----------------

    [Fact]
    public void OpenFile_ReadsTheFileIntoATab()
    {
        using var shell = new ShellViewModel();
        string path = WriteFile("content.json");

        DocumentViewModel form = shell.OpenFile(path);

        Assert.Single(shell.Documents);
        Assert.Same(form, shell.ActiveDocument);
        Assert.Equal("content.json", form.FileName);
        Assert.False(form.IsDirty);
    }

    [Fact]
    public void OpenFile_TheSamePathTwice_ShowsTheOpenTab()
    {
        using var shell = new ShellViewModel();
        string path = WriteFile("content.json");
        DocumentViewModel first = shell.OpenFile(path);
        shell.NewDocument();

        DocumentViewModel again = shell.OpenFile(path);

        Assert.Equal(2, shell.Documents.Count);
        Assert.Same(first, again);
        Assert.Same(first, shell.ActiveDocument);
    }

    [Fact]
    public void OpenFile_ARelativePath_CountsAsTheSameTab()
    {
        using var shell = new ShellViewModel();
        string path = WriteFile("content.json");
        DocumentViewModel first = shell.OpenFile(path);

        DocumentViewModel again = shell.OpenFile(Path.Combine(_directory, ".", "content.json"));

        Assert.Single(shell.Documents);
        Assert.Same(first, again);
    }

    [Fact]
    public void OpenFile_TwoFiles_KeepsBothTabs()
    {
        using var shell = new ShellViewModel();

        shell.OpenFile(WriteFile("one.json"));
        DocumentViewModel second = shell.OpenFile(WriteFile("two.json"));

        Assert.Equal(2, shell.Documents.Count);
        Assert.Same(second, shell.ActiveDocument);
    }

    // ---------------- Closing tabs ----------------

    [Fact]
    public void CloseDocument_TheOnlyTab_LeavesTheShellEmpty()
    {
        using var shell = new ShellViewModel();
        DocumentViewModel form = shell.NewDocument();

        shell.CloseDocument(form);

        Assert.Empty(shell.Documents);
        Assert.Null(shell.ActiveDocument);
        Assert.False(shell.HasDocument);
    }

    [Fact]
    public void CloseDocument_TheShownTab_ShowsTheOneOnItsRight()
    {
        using var shell = new ShellViewModel();
        DocumentViewModel first = shell.NewDocument();
        DocumentViewModel second = shell.NewDocument();
        shell.ActiveDocument = first;

        shell.CloseDocument(first);

        Assert.Same(second, shell.ActiveDocument);
    }

    [Fact]
    public void CloseDocument_TheLastTab_ShowsTheOneOnItsLeft()
    {
        using var shell = new ShellViewModel();
        DocumentViewModel first = shell.NewDocument();
        DocumentViewModel second = shell.NewDocument();

        shell.CloseDocument(second);

        Assert.Same(first, shell.ActiveDocument);
    }

    [Fact]
    public void CloseDocument_ATabThatIsNotShown_LeavesTheShownOneAlone()
    {
        using var shell = new ShellViewModel();
        DocumentViewModel first = shell.NewDocument();
        DocumentViewModel second = shell.NewDocument();

        shell.CloseDocument(first);

        Assert.Same(second, shell.ActiveDocument);
        Assert.Single(shell.Documents);
    }

    [Fact]
    public void CloseDocument_ATabThatIsNotOpen_DoesNothing()
    {
        using var shell = new ShellViewModel();
        DocumentViewModel form = shell.NewDocument();
        using var other = new ShellViewModel();
        DocumentViewModel stranger = other.NewDocument();

        shell.CloseDocument(stranger);

        Assert.Single(shell.Documents);
        Assert.Same(form, shell.ActiveDocument);
    }

    [Fact]
    public void MoveDocument_ToALaterPlace_ReordersTheStrip()
    {
        using var shell = new ShellViewModel();
        DocumentViewModel one = shell.OpenFile(WriteFile("one.json"));
        DocumentViewModel two = shell.OpenFile(WriteFile("two.json"));
        DocumentViewModel three = shell.OpenFile(WriteFile("three.json"));

        shell.MoveDocument(one, 2);

        Assert.Equal([two, three, one], shell.Documents);
    }

    [Fact]
    public void MoveDocument_ToAnEarlierPlace_ReordersTheStrip()
    {
        using var shell = new ShellViewModel();
        DocumentViewModel one = shell.OpenFile(WriteFile("one.json"));
        DocumentViewModel two = shell.OpenFile(WriteFile("two.json"));
        DocumentViewModel three = shell.OpenFile(WriteFile("three.json"));

        shell.MoveDocument(three, 0);

        Assert.Equal([three, one, two], shell.Documents);
    }

    [Fact]
    public void MoveDocument_ATabThatIsNotShown_KeepsTheShownOne()
    {
        using var shell = new ShellViewModel();
        DocumentViewModel one = shell.OpenFile(WriteFile("one.json"));
        DocumentViewModel two = shell.OpenFile(WriteFile("two.json"));

        shell.MoveDocument(one, 1);

        Assert.Same(two, shell.ActiveDocument);
    }

    [Fact]
    public void MoveDocument_PastTheEnd_DoesNothing()
    {
        using var shell = new ShellViewModel();
        DocumentViewModel one = shell.OpenFile(WriteFile("one.json"));
        DocumentViewModel two = shell.OpenFile(WriteFile("two.json"));

        shell.MoveDocument(one, 2);
        shell.MoveDocument(one, -1);

        Assert.Equal([one, two], shell.Documents);
    }

    [Fact]
    public void MoveDocument_ATabThatIsNotOpen_DoesNothing()
    {
        using var shell = new ShellViewModel();
        DocumentViewModel one = shell.OpenFile(WriteFile("one.json"));
        DocumentViewModel two = shell.OpenFile(WriteFile("two.json"));
        using var other = new ShellViewModel();
        DocumentViewModel stranger = other.NewDocument();

        shell.MoveDocument(stranger, 0);

        Assert.Equal([one, two], shell.Documents);
    }

    [Fact]
    public void Dispose_TheShell_ClosesEveryTab()
    {
        var shell = new ShellViewModel();
        shell.OpenFile(WriteFile("one.json"));
        shell.OpenFile(WriteFile("two.json"));

        shell.Dispose();

        Assert.Empty(shell.Documents);
        Assert.Null(shell.ActiveDocument);
    }
}
