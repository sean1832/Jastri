using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class BreadcrumbTests
{
    private const string DataJson = """
        {
          "products": [
            {
              "name": "Blue Tee",
              "price": 39,
              "variants": [
                { "size": "Small", "sku": "BT-S" },
                { "size": "Large", "sku": "BT-L" }
              ]
            },
            {
              "name": "",
              "price": 89,
              "variants": [
                { "size": "Medium", "sku": "GH-M" }
              ]
            }
          ]
        }
        """;

    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "products": {
              "type": "array",
              "title": "Products",
              "items": {
                "type": "object",
                "properties": {
                  "name": { "type": "string", "title": "Name" },
                  "price": { "type": "number", "title": "Price" },
                  "variants": {
                    "type": "array",
                    "title": "Variants",
                    "items": {
                      "type": "object",
                      "properties": {
                        "size": { "type": "string", "title": "Size" },
                        "sku": { "type": "string", "title": "SKU" }
                      }
                    }
                  }
                }
              }
            }
          }
        }
        """;

    private static DocumentViewModel Sample(out Document document)
    {
        document = Document.Parse(DataJson, SchemaJson);
        return new DocumentViewModel(document);
    }

    // ---------------- The root ----------------

    [Fact]
    public void New_AtTheRoot_IsNotZoomed()
    {
        using DocumentViewModel form = Sample(out _);

        Assert.Equal("", form.CurrentPointer);
        Assert.False(form.IsZoomed);
    }

    [Fact]
    public void New_AtTheRoot_HasNoCrumbs()
    {
        using DocumentViewModel form = Sample(out _);

        Assert.Empty(form.Crumbs);
    }

    [Fact]
    public void LeafLabel_AtTheRoot_IsTheFileName()
    {
        using DocumentViewModel form = Sample(out _);

        Assert.Equal(form.FileName, form.LeafLabel);
    }

    // ---------------- Zooming ----------------

    [Fact]
    public void ZoomTo_ARow_ShowsThatRowsFields()
    {
        using DocumentViewModel form = Sample(out _);

        form.ZoomTo("/products/0");

        Assert.Equal(3, form.Fields.Count);
        Assert.Equal("/products/0/name", form.Fields[0].Pointer);
        Assert.Equal("/products/0/price", form.Fields[1].Pointer);
        Assert.Equal("/products/0/variants", form.Fields[2].Pointer);
    }

    [Fact]
    public void ZoomTo_ARow_IsZoomed()
    {
        using DocumentViewModel form = Sample(out _);

        form.ZoomTo("/products/0");

        Assert.Equal("/products/0", form.CurrentPointer);
        Assert.True(form.IsZoomed);
    }

    [Fact]
    public void ZoomTo_TheSamePointer_KeepsTheFields()
    {
        using DocumentViewModel form = Sample(out _);
        FieldViewModel before = form.Fields[0];

        form.ZoomTo("");

        Assert.Same(before, form.Fields[0]);
    }

    [Fact]
    public void ZoomTo_BackToTheRoot_ShowsTheWholeDocument()
    {
        using DocumentViewModel form = Sample(out _);
        form.ZoomTo("/products/0");

        form.ZoomTo("");

        Assert.False(form.IsZoomed);
        Assert.Single(form.Fields);
        Assert.Equal("/products", form.Fields[0].Pointer);
    }

    // ---------------- Crumbs ----------------

    [Fact]
    public void Crumbs_OneRowDeep_HoldTheFileNameOnly()
    {
        using DocumentViewModel form = Sample(out _);

        form.ZoomTo("/products/0");

        Assert.Single(form.Crumbs);
        Assert.Equal(form.FileName, form.Crumbs[0].Label);
        Assert.Equal("", form.Crumbs[0].Pointer);
    }

    [Fact]
    public void LeafLabel_ARow_IsItsFirstTextValue()
    {
        using DocumentViewModel form = Sample(out _);

        form.ZoomTo("/products/0");

        Assert.Equal("Blue Tee", form.LeafLabel);
    }

    [Fact]
    public void LeafLabel_ARowWithNoText_IsItsIndex()
    {
        using DocumentViewModel form = Sample(out _);

        form.ZoomTo("/products/1");

        Assert.Equal("#1", form.LeafLabel);
    }

    [Fact]
    public void Crumbs_TwoRowsDeep_SkipTheListSegments()
    {
        using DocumentViewModel form = Sample(out _);

        form.ZoomTo("/products/0/variants/1");

        Assert.Equal(2, form.Crumbs.Count);
        Assert.Equal(form.FileName, form.Crumbs[0].Label);
        Assert.Equal("", form.Crumbs[0].Pointer);
        Assert.Equal("Blue Tee", form.Crumbs[1].Label);
        Assert.Equal("/products/0", form.Crumbs[1].Pointer);
        Assert.Equal("Large", form.LeafLabel);
    }

    [Fact]
    public void Crumbs_TheLastOne_HasNoNext()
    {
        using DocumentViewModel form = Sample(out _);

        form.ZoomTo("/products/0/variants/1");

        Assert.True(form.Crumbs[0].HasNext);
        Assert.False(form.Crumbs[1].HasNext);
    }

    [Fact]
    public void Crumbs_ARenameUpThePath_RenamesTheCrumb()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.ZoomTo("/products/0/variants/0");

        document.Set("/products/0/name", "Red Tee");

        Assert.Equal("Red Tee", form.Crumbs[1].Label);
    }

    [Fact]
    public void LeafLabel_TheOpenRowIsRenamed_Follows()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.ZoomTo("/products/0");

        document.Set("/products/0/name", "Red Tee");

        Assert.Equal("Red Tee", form.LeafLabel);
    }

    // ---------------- The open row goes away ----------------

    [Fact]
    public void Removing_TheOpenRow_WalksBackToTheParentRow()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.ZoomTo("/products/0/variants/1");

        document.Remove("/products/0/variants/1");

        Assert.Equal("/products/0", form.CurrentPointer);
        Assert.Equal("Blue Tee", form.LeafLabel);
    }

    [Fact]
    public void Removing_AnAncestorRow_WalksBackToTheRoot()
    {
        Document document = Document.Parse("""
            {
              "products": [
                { "name": "Only", "price": 1, "variants": [ { "size": "Small", "sku": "O-S" } ] }
              ]
            }
            """, SchemaJson);
        using var form = new DocumentViewModel(document);
        form.ZoomTo("/products/0/variants/0");

        document.Remove("/products/0");

        Assert.Equal("", form.CurrentPointer);
        Assert.False(form.IsZoomed);
    }

    [Fact]
    public void Removing_AnotherRow_LeavesTheOpenRowAlone()
    {
        using DocumentViewModel form = Sample(out Document document);
        form.ZoomTo("/products/1");

        document.Remove("/products/1/variants/0");

        Assert.Equal("/products/1", form.CurrentPointer);
    }

    // ---------------- One split pane at a time ----------------

    [Fact]
    public void ObjectList_AtTheTopOfTheView_ShowsTheOverview()
    {
        using DocumentViewModel form = Sample(out _);

        var products = (ListFieldViewModel)form.Fields[0];

        Assert.True(products.IsObjectList);
        Assert.True(products.ShowOverview);
        Assert.False(products.FoldsRows);
    }

    [Fact]
    public void ObjectList_InsideARow_ShowsBarsThatFoldOpen()
    {
        using DocumentViewModel form = Sample(out _);
        var products = (ListFieldViewModel)form.Fields[0];

        FieldViewModel row = products.Children[0];
        var variants = (ListFieldViewModel)row.Children[2];

        Assert.True(variants.FoldsRows);
        Assert.True(variants.ShowBars);
        Assert.True(variants.CanFold);
        Assert.False(variants.IsTooDeep);
        Assert.False(variants.ShowOverview);
        Assert.False(variants.IsSplit);
    }

    [Fact]
    public void ObjectList_InsideARow_FoldsThePickedRowOpen()
    {
        using DocumentViewModel form = Sample(out _);
        var products = (ListFieldViewModel)form.Fields[0];
        var variants = (ListFieldViewModel)products.Children[0].Children[2];

        var row = (GroupFieldViewModel)variants.Children[0];
        variants.SelectedItem = row;

        Assert.True(row.IsOpen);
        Assert.Equal("", form.CurrentPointer);   // a pick never leaves the page
    }

    [Fact]
    public void ObjectList_InsideARow_ClosesTheRowItHadOpen()
    {
        using DocumentViewModel form = Sample(out _);
        var products = (ListFieldViewModel)form.Fields[0];
        var variants = (ListFieldViewModel)products.Children[0].Children[2];

        var first = (GroupFieldViewModel)variants.Children[0];
        var second = (GroupFieldViewModel)variants.Children[1];
        variants.SelectedItem = first;
        variants.SelectedItem = second;

        Assert.False(first.IsOpen);
        Assert.True(second.IsOpen);
    }

    [Fact]
    public void ObjectList_AfterADive_GetsItsSplitPaneBack()
    {
        using DocumentViewModel form = Sample(out _);

        form.ZoomTo("/products/0");
        var variants = (ListFieldViewModel)form.Fields[2];

        Assert.True(variants.ShowOverview);
        Assert.False(variants.FoldsRows);
    }
}
