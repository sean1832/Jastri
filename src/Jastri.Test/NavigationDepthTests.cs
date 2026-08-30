using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class NavigationDepthTests
{
    // Four object lists inside one another. The schema is guessed, so the data is the whole fixture.
    private const string DataJson = """
        {
          "a": [ { "name": "one", "b": [ { "name": "two", "c": [ { "name": "three", "d": [ { "leaf": "four" } ] } ] } ] } ]
        }
        """;

    private static DocumentViewModel Sample()
    {
        return new DocumentViewModel(Document.Parse(DataJson));
    }

    private static ListFieldViewModel Nested(DocumentViewModel form, params string[] steps)
    {
        var list = (ListFieldViewModel)form.Fields[0];
        foreach (string step in steps)
        {
            FieldViewModel row = list.Children[0];
            foreach (FieldViewModel child in row.Children)
            {
                if (child.Pointer.EndsWith("/" + step, StringComparison.Ordinal))
                {
                    list = (ListFieldViewModel)child;
                    break;
                }
            }
        }

        return list;
    }

    // ---------------- Depth ----------------

    [Fact]
    public void RowDepth_ALisAtTheTopOfThePage_CountsOne()
    {
        using DocumentViewModel form = Sample();

        Assert.Equal(1, Nested(form).RowDepth);
    }

    [Fact]
    public void CanFold_AListInsideARow_FoldsItsRowsOpen()
    {
        using DocumentViewModel form = Sample();

        ListFieldViewModel b = Nested(form, "b");

        Assert.Equal(2, b.RowDepth);
        Assert.True(b.CanFold);
        Assert.False(b.IsTooDeep);
    }

    [Fact]
    public void IsTooDeep_TheLastRowTheDepthAllows_StillFolds()
    {
        using DocumentViewModel form = Sample();

        ListFieldViewModel c = Nested(form, "b", "c");

        Assert.Equal(3, c.RowDepth);
        Assert.True(c.CanFold);
        Assert.False(c.IsTooDeep);
    }

    [Fact]
    public void IsTooDeep_OneRowPastTheDepth_DivesInstead()
    {
        using DocumentViewModel form = Sample();

        ListFieldViewModel d = Nested(form, "b", "c", "d");

        Assert.Equal(4, d.RowDepth);
        Assert.True(d.IsTooDeep);
        Assert.False(d.CanFold);
        Assert.True(d.ShowBars);
        Assert.NotEqual("", d.DepthNotice);
    }

    [Fact]
    public void SelectedItem_ARowPastTheDepth_IsMarkedButNotFoldedOpen()
    {
        using DocumentViewModel form = Sample();
        ListFieldViewModel d = Nested(form, "b", "c", "d");

        var row = (GroupFieldViewModel)d.Children[0];
        d.SelectedItem = row;

        Assert.False(row.IsOpen);
    }

    [Fact]
    public void Reveal_AFieldPastTheDepth_DivesToItsRow()
    {
        using DocumentViewModel form = Sample();

        form.Reveal("/a/0/b/0/c/0/d/0/leaf");

        Assert.Equal("/a/0/b/0/c/0/d/0", form.CurrentPointer);
    }

    // ---------------- Going up ----------------

    [Fact]
    public void GoUp_FromADivedPage_ShowsThePageAbove()
    {
        using DocumentViewModel form = Sample();
        form.Reveal("/a/0/b/0/c/0/d/0/leaf");

        form.GoUp();

        Assert.Equal("/a/0/b/0/c/0", form.CurrentPointer);
    }

    [Fact]
    public void GoUp_FromATopLevelRow_ShowsTheWholeDocument()
    {
        using DocumentViewModel form = Sample();
        form.ZoomTo("/a/0");

        form.GoUp();

        Assert.Equal("", form.CurrentPointer);
        Assert.False(form.IsZoomed);
    }

    [Fact]
    public void GoUp_AtTheRoot_ChangesNothing()
    {
        using DocumentViewModel form = Sample();

        form.GoUp();

        Assert.Equal("", form.CurrentPointer);
    }

    // ---------------- The explorer ----------------

    [Fact]
    public void SelectNode_ARowOfAList_NeverLeavesThePage()
    {
        using DocumentViewModel form = Sample();
        TreeNodeViewModel node = Node(form, "/a");
        form.SelectNode(node);

        form.SelectNode(Node(form, "/a/0"));

        Assert.Equal("", form.CurrentPointer);
    }

    [Fact]
    public void DiveNode_ARowOfAList_OpensItOnItsOwnPage()
    {
        using DocumentViewModel form = Sample();
        form.SelectNode(Node(form, "/a"));

        form.DiveNode(Node(form, "/a/0"));

        Assert.Equal("/a/0", form.CurrentPointer);
    }

    [Fact]
    public void SelectNode_AFieldAboveThisPage_ClimbsToThePageThatHoldsIt()
    {
        using DocumentViewModel form = Sample();
        form.ZoomTo("/a/0");

        form.SelectNode(Node(form, "/a"));

        Assert.Equal("", form.CurrentPointer);
    }

    [Fact]
    public void CanDive_ARowOfAList_IsTrue()
    {
        using DocumentViewModel form = Sample();
        form.SelectNode(Node(form, "/a"));

        Assert.True(Node(form, "/a/0").CanDive);
    }

    [Fact]
    public void CanDive_AKeyOfAnObject_IsFalse()
    {
        using DocumentViewModel form = Sample();

        Assert.False(Node(form, "/a").CanDive);
    }

    private static TreeNodeViewModel Node(DocumentViewModel form, string pointer)
    {
        foreach (TreeNodeViewModel node in form.Nodes)
        {
            if (node.Pointer == pointer)
                return node;
        }

        throw new InvalidOperationException("No explorer row for " + pointer);
    }
}
