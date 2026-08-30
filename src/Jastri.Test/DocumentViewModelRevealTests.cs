using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class DocumentViewModelRevealTests
{
    // servers is an array of objects, so it takes the one split pane at the root.
    // Each row holds ports, a second array of objects, which therefore folds its rows open instead.
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "site": {
              "type": "object",
              "properties": {
                "name": { "type": "string" }
              }
            },
            "servers": {
              "type": "array",
              "items": {
                "type": "object",
                "properties": {
                  "host": { "type": "string" },
                  "ports": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "properties": {
                        "label": { "type": "string" },
                        "number": { "type": "integer" }
                      }
                    }
                  }
                }
              }
            }
          }
        }
        """;

    private const string DataJson = """
        {
          "site": { "name": "Home" },
          "servers": [
            { "host": "web-01", "ports": [ { "label": "http", "number": 80 } ] },
            { "host": "web-02", "ports": [ { "label": "ssh", "number": 22 } ] }
          ]
        }
        """;

    private static DocumentViewModel Sample()
    {
        return new DocumentViewModel(Document.Parse(DataJson, SchemaJson));
    }

    [Fact]
    public void Reveal_AFieldAtTheRoot_LeavesTheFormWhereItIs()
    {
        using DocumentViewModel form = Sample();

        form.Reveal("/site/name");

        Assert.Equal("", form.CurrentPointer);
    }

    [Fact]
    public void Reveal_AFieldInsideAGroup_OpensThatGroup()
    {
        using DocumentViewModel form = Sample();
        var site = (GroupFieldViewModel)form.Fields[0];
        Assert.False(site.IsExpanded);

        form.Reveal("/site/name");

        Assert.True(site.IsExpanded);
    }

    [Fact]
    public void Reveal_AFieldInASplitRow_OpensThatRowInTheDetailPane()
    {
        using DocumentViewModel form = Sample();

        form.Reveal("/servers/1/host");

        Assert.Equal("", form.CurrentPointer);
        var servers = (ListFieldViewModel)form.Fields[1];
        Assert.True(servers.IsExpanded);
        Assert.True(servers.IsSplit);
        Assert.Equal("/servers/1", servers.SelectedItem?.Pointer);
    }

    [Fact]
    public void Reveal_AFieldInANestedRow_StaysOnThePage()
    {
        using DocumentViewModel form = Sample();

        form.Reveal("/servers/1/ports/0/number");

        // the nested row folds open under its bar, so nothing has to leave the page
        Assert.Equal("", form.CurrentPointer);
        Assert.Empty(form.Crumbs);
    }

    [Fact]
    public void Reveal_AFieldInANestedRow_FoldsThatRowOpen()
    {
        using DocumentViewModel form = Sample();

        form.Reveal("/servers/1/ports/0/number");

        var servers = (ListFieldViewModel)form.Fields[1];
        var ports = (ListFieldViewModel)servers.SelectedItem!.Children[1];

        Assert.Equal("/servers/1/ports/0", ports.SelectedItem?.Pointer);
        Assert.True(((GroupFieldViewModel)ports.SelectedItem!).IsOpen);
    }

    [Fact]
    public void Reveal_AListItself_OpensTheListAndNoRow()
    {
        using DocumentViewModel form = Sample();

        form.Reveal("/servers");

        Assert.Equal("", form.CurrentPointer);
        var servers = (ListFieldViewModel)form.Fields[1];
        Assert.True(servers.IsExpanded);
        Assert.True(servers.ShowOverview);
        Assert.Null(servers.SelectedItem);
    }

    [Fact]
    public void Reveal_FromAZoomedPage_WalksBackToTheRoot()
    {
        using DocumentViewModel form = Sample();
        form.ZoomTo("/servers/0");

        form.Reveal("/site/name");

        Assert.Equal("", form.CurrentPointer);
        var site = (GroupFieldViewModel)form.Fields[0];
        Assert.True(site.IsExpanded);
    }

    [Fact]
    public void Reveal_APointerWithNoWidget_ChangesNothing()
    {
        using DocumentViewModel form = Sample();

        form.Reveal("/missing/deep");

        Assert.Equal("", form.CurrentPointer);
    }

    [Fact]
    public void Reveal_TheWholeDocument_GoesBackToTheRoot()
    {
        using DocumentViewModel form = Sample();
        form.ZoomTo("/servers/0");

        form.Reveal("");

        Assert.Equal("", form.CurrentPointer);
    }
}
