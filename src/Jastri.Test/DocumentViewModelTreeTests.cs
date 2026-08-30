using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class DocumentViewModelTreeTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "title": { "type": "string", "minLength": 3 },
            "count": { "type": "integer" },
            "tags": { "type": "array", "items": { "type": "string" } },
            "site": {
              "type": "object",
              "properties": {
                "name": { "type": "string" }
              }
            }
          }
        }
        """;

    private const string DataJson = """
        {
          "title": "Hello",
          "count": 3,
          "tags": [ "a", "b" ],
          "site": { "name": "Home" }
        }
        """;

    private static DocumentViewModel Sample(out Document document)
    {
        document = Document.Parse(DataJson, SchemaJson);
        return new DocumentViewModel(document);
    }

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
    public void Nodes_OnOpen_ListTheTopLevelKeysInFileOrder()
    {
        using DocumentViewModel form = Sample(out _);

        Assert.Equal(4, form.Nodes.Count);
        Assert.Equal("/title", form.Nodes[0].Pointer);
        Assert.Equal("/count", form.Nodes[1].Pointer);
        Assert.Equal("/tags", form.Nodes[2].Pointer);
        Assert.Equal("/site", form.Nodes[3].Pointer);
    }

    [Fact]
    public void Nodes_OnOpen_AreAllClosed()
    {
        using DocumentViewModel form = Sample(out _);

        foreach (TreeNodeViewModel node in form.Nodes)
        {
            Assert.False(node.IsExpanded);
        }
    }

    [Fact]
    public void Preview_EachKind_ReadsAsThatKind()
    {
        using DocumentViewModel form = Sample(out _);

        Assert.Equal("\"Hello\"", Node(form, "/title").Preview);
        Assert.Equal("3", Node(form, "/count").Preview);
        Assert.Equal("[2]", Node(form, "/tags").Preview);
        Assert.Equal("{ 1 }", Node(form, "/site").Preview);
    }

    [Fact]
    public void HasChildren_OnlyContainers_CarryIt()
    {
        using DocumentViewModel form = Sample(out _);

        Assert.False(Node(form, "/title").HasChildren);
        Assert.True(Node(form, "/tags").HasChildren);
        Assert.True(Node(form, "/site").HasChildren);
    }

    [Fact]
    public void ToggleNode_AnObject_ListsItsKeysBelowIt()
    {
        using DocumentViewModel form = Sample(out _);

        form.ToggleNode(Node(form, "/site"));

        Assert.Equal(5, form.Nodes.Count);
        Assert.Equal("/site/name", form.Nodes[4].Pointer);
        Assert.Equal(1, form.Nodes[4].Depth);
        Assert.Equal("name", form.Nodes[4].Key);
    }

    [Fact]
    public void ToggleNode_AnArray_NamesEachRowByItsIndex()
    {
        using DocumentViewModel form = Sample(out _);

        form.ToggleNode(Node(form, "/tags"));

        Assert.Equal("/tags/0", form.Nodes[3].Pointer);
        Assert.Equal("0", form.Nodes[3].Key);
        Assert.Equal("\"a\"", form.Nodes[3].Preview);
        Assert.Equal("/tags/1", form.Nodes[4].Pointer);
    }

    [Fact]
    public void ToggleNode_Twice_ClosesTheRowAgain()
    {
        using DocumentViewModel form = Sample(out _);

        form.ToggleNode(Node(form, "/site"));
        form.ToggleNode(Node(form, "/site"));

        Assert.Equal(4, form.Nodes.Count);
        Assert.False(Node(form, "/site").IsExpanded);
    }

    [Fact]
    public void ToggleNode_ALeaf_DoesNothing()
    {
        using DocumentViewModel form = Sample(out _);

        form.ToggleNode(Node(form, "/title"));

        Assert.Equal(4, form.Nodes.Count);
    }

    [Fact]
    public void Nodes_AfterAValueEdit_ShowTheNewPreview()
    {
        using DocumentViewModel form = Sample(out Document document);

        document.Set("/title", "Goodbye");

        Assert.Equal("\"Goodbye\"", Node(form, "/title").Preview);
    }

    [Fact]
    public void Nodes_AfterAValueEdit_KeepTheSameRows()
    {
        using DocumentViewModel form = Sample(out Document document);
        TreeNodeViewModel before = Node(form, "/title");

        document.Set("/title", "Goodbye");

        Assert.Same(before, Node(form, "/title"));
    }

    [Fact]
    public void Nodes_AfterAddingARow_ListTheNewRow()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.ToggleNode(Node(form, "/tags"));

        document.Insert("/tags/-", "c");

        Assert.Equal("/tags/2", form.Nodes[5].Pointer);
        Assert.Equal("[3]", Node(form, "/tags").Preview);
    }

    [Fact]
    public void Nodes_AfterAddingARow_KeepTheOpenRowsOpen()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.ToggleNode(Node(form, "/site"));

        document.Insert("/tags/-", "c");

        Assert.True(Node(form, "/site").IsExpanded);
    }

    [Fact]
    public void HasError_ABrokenRule_MarksThatRow()
    {
        using DocumentViewModel form = Sample(out Document document);
        Assert.False(Node(form, "/title").HasError);

        document.Set("/title", "no");

        Assert.True(Node(form, "/title").HasError);
    }

    [Fact]
    public void HasError_AMendedRule_ClearsThatRow()
    {
        using DocumentViewModel form = Sample(out Document document);
        document.Set("/title", "no");

        document.Set("/title", "Hello again");

        Assert.False(Node(form, "/title").HasError);
    }

    [Fact]
    public void SelectNode_ARow_MarksItAndClearsTheOthers()
    {
        using DocumentViewModel form = Sample(out _);

        form.SelectNode(Node(form, "/count"));

        Assert.True(Node(form, "/count").IsSelected);
        Assert.False(Node(form, "/title").IsSelected);
    }

    [Fact]
    public void SelectNode_AKeyInsideAGroup_OpensThatGroupInTheForm()
    {
        using DocumentViewModel form = Sample(out _);
        form.ToggleNode(Node(form, "/site"));

        form.SelectNode(Node(form, "/site/name"));

        var site = (GroupFieldViewModel)form.Fields[3];
        Assert.Equal("/site", site.Pointer);
        Assert.True(site.IsExpanded);
    }

    [Fact]
    public void SelectNode_ARowWithChildren_OpensIt()
    {
        using DocumentViewModel form = Sample(out _);

        form.SelectNode(Node(form, "/site"));

        Assert.True(Node(form, "/site").IsExpanded);
        Assert.True(Node(form, "/site").IsSelected);
        Assert.Equal("/site/name", form.Nodes[4].Pointer);
    }

    [Fact]
    public void SelectNode_AnOpenRow_LeavesItOpen()
    {
        using DocumentViewModel form = Sample(out _);
        form.ToggleNode(Node(form, "/site"));

        form.SelectNode(Node(form, "/site"));

        Assert.True(Node(form, "/site").IsExpanded);
    }

    [Fact]
    public void Preview_ALongString_IsCutShort()
    {
        Document document = Document.Parse("""{ "title": "The quick brown fox jumps over the lazy dog" }""");
        using var form = new DocumentViewModel(document);

        Assert.Equal("\"The quick brown fox jump...\"", Node(form, "/title").Preview);
    }
}
