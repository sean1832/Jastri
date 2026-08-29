using Jastri.Core;
using Jastri.Desktop.ViewModels;

namespace Jastri.Test;

public class ShellViewModelModeTests
{
    private const string DataJson = """
        {
          "title": "Hello",
          "tags": [ "a" ]
        }
        """;

    private static TreeNodeViewModel Node(DocumentViewModel form, string pointer)
    {
        foreach (TreeNodeViewModel node in form.Nodes)
        {
            if (node.Pointer == pointer)
                return node;
        }
        throw new InvalidOperationException("No tree row for " + pointer);
    }

    [Fact]
    public void IsDesignMode_OnStart_IsOff()
    {
        using var shell = new ShellViewModel();

        Assert.False(shell.IsDesignMode);
        Assert.True(shell.IsEditMode);
    }

    [Fact]
    public void IsDesignMode_TurnedOn_FlipsTheEditFlag()
    {
        using var shell = new ShellViewModel();

        shell.IsDesignMode = true;

        Assert.False(shell.IsEditMode);
    }

    [Fact]
    public void IsDesignMode_TurnedOn_RaisesBothFlags()
    {
        using var shell = new ShellViewModel();
        List<string?> raised = [];
        shell.PropertyChanged += (_, e) => raised.Add(e.PropertyName);

        shell.IsDesignMode = true;

        Assert.Contains(nameof(ShellViewModel.IsDesignMode), raised);
        Assert.Contains(nameof(ShellViewModel.IsEditMode), raised);
    }

    [Fact]
    public void IsDesignMode_SetToTheSameValue_RaisesNothing()
    {
        using var shell = new ShellViewModel();
        List<string?> raised = [];
        shell.PropertyChanged += (_, e) => raised.Add(e.PropertyName);

        shell.IsDesignMode = false;

        Assert.Empty(raised);
    }

    [Fact]
    public void IsDesignMode_TurnedOn_ReachesEveryOpenTab()
    {
        using var shell = new ShellViewModel();
        DocumentViewModel first = shell.AddDocument(Document.Parse(DataJson));
        DocumentViewModel second = shell.AddDocument(Document.Parse(DataJson));

        shell.IsDesignMode = true;

        Assert.True(first.IsDesignMode);
        Assert.True(second.IsDesignMode);
    }

    [Fact]
    public void IsDesignMode_TurnedOffAgain_ReachesEveryOpenTab()
    {
        using var shell = new ShellViewModel();
        DocumentViewModel form = shell.AddDocument(Document.Parse(DataJson));
        shell.IsDesignMode = true;

        shell.IsDesignMode = false;

        Assert.False(form.IsDesignMode);
    }

    [Fact]
    public void AddDocument_WhileInDesignMode_OpensTheTabInDesignMode()
    {
        using var shell = new ShellViewModel();
        shell.IsDesignMode = true;

        DocumentViewModel form = shell.AddDocument(Document.Parse(DataJson));

        Assert.True(form.IsDesignMode);
    }

    [Fact]
    public void AddDocument_WhileInEditMode_OpensTheTabInEditMode()
    {
        using var shell = new ShellViewModel();

        DocumentViewModel form = shell.AddDocument(Document.Parse(DataJson));

        Assert.False(form.IsDesignMode);
    }

    [Fact]
    public void ShowEye_InEditMode_IsOffOnEveryRow()
    {
        using var shell = new ShellViewModel();
        DocumentViewModel form = shell.AddDocument(Document.Parse(DataJson));

        foreach (TreeNodeViewModel node in form.Nodes)
        {
            Assert.False(node.ShowEye);
        }
    }

    [Fact]
    public void ShowEye_InDesignMode_IsOnForAnObjectKey()
    {
        using var shell = new ShellViewModel();
        DocumentViewModel form = shell.AddDocument(Document.Parse(DataJson));

        shell.IsDesignMode = true;

        Assert.True(Node(form, "/title").ShowEye);
    }

    [Fact]
    public void ShowEye_InDesignMode_StaysOffForAnArrayRow()
    {
        using var shell = new ShellViewModel();
        DocumentViewModel form = shell.AddDocument(Document.Parse(DataJson));
        shell.IsDesignMode = true;

        form.ToggleNode(Node(form, "/tags"));

        Assert.False(Node(form, "/tags/0").ShowEye);
    }

    [Fact]
    public void ShowEye_AfterTheTreeRebuilds_KeepsTheMode()
    {
        using var shell = new ShellViewModel();
        Document document = Document.Parse(DataJson);
        DocumentViewModel form = shell.AddDocument(document);
        shell.IsDesignMode = true;

        document.Insert("/extra", "x");

        Assert.True(Node(form, "/extra").ShowEye);
    }

    [Fact]
    public void ShowEye_BackInEditMode_IsOffAgain()
    {
        using var shell = new ShellViewModel();
        DocumentViewModel form = shell.AddDocument(Document.Parse(DataJson));
        shell.IsDesignMode = true;

        shell.IsDesignMode = false;

        Assert.False(Node(form, "/title").ShowEye);
    }
}
