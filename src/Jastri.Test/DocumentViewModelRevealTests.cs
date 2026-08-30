using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class DocumentViewModelRevealTests
{
    // servers is an array of objects, so it takes the one split pane at the root.
    // Each row holds ports, a second array of objects, which therefore opens on its own page.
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
    public void Reveal_AFieldInANestedRow_ZoomsToThatRow()
    {
        using DocumentViewModel form = Sample();

        form.Reveal("/servers/1/ports/0/number");

        // a second split pane will not fit, so the nested row takes the whole page
        Assert.Equal("/servers/1/ports/0", form.CurrentPointer);
        Assert.Equal("ssh", form.LeafLabel);
    }

    [Fact]
    public void Reveal_AFieldInANestedRow_PutsThatRowsFieldsOnThePage()
    {
        using DocumentViewModel form = Sample();

        form.Reveal("/servers/1/ports/0/number");

        Assert.Equal(2, form.Fields.Count);
        Assert.Equal("/servers/1/ports/0/label", form.Fields[0].Pointer);
        Assert.Equal("/servers/1/ports/0/number", form.Fields[1].Pointer);
    }

    [Fact]
    public void Reveal_AFieldInANestedRow_LeavesEveryStepAboveInTheTrail()
    {
        using DocumentViewModel form = Sample();

        form.Reveal("/servers/1/ports/0/number");

        Assert.Equal(2, form.Crumbs.Count);
        Assert.Equal("", form.Crumbs[0].Pointer);
        Assert.Equal("/servers/1", form.Crumbs[1].Pointer);
        Assert.Equal("web-02", form.Crumbs[1].Label);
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
