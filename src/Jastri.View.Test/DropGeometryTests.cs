using System.Text.Json.Nodes;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Threading;
using Avalonia.VisualTree;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;
using Jastri.Desktop.Views.Fields;

namespace Jastri.View.Test;

/// <summary>
/// Where a drag lands, read off the real form after a real layout. The drop is answered by
/// geometry, so nothing but a laid out view can say whether the answer is right.
/// </summary>
[Collection(HeadlessCollection.Name)]
public class DropGeometryTests
{
    private readonly HeadlessAppFixture _app;

    public DropGeometryTests(HeadlessAppFixture app)
    {
        _app = app;
    }

    private sealed record Form(Window Window, DocumentView View, DocumentViewModel Model, Document Document);

    private static Form Show(Document document)
    {
        var model = new DocumentViewModel(document) { IsDesignMode = true };
        var view = new DocumentView { DataContext = model };
        var window = new Window { Content = view, Width = 900, Height = 1200 };
        window.Show();
        Dispatcher.UIThread.RunJobs();
        window.UpdateLayout();
        return new Form(window, view, model, document);
    }

    // The slot a field draws in, in view coordinates. Only the copy on screen counts.
    private static Rect SlotOf(DocumentView view, string pointer)
    {
        foreach (Visual node in view.GetVisualDescendants())
        {
            if (node is not FieldSlot { DataContext: FieldViewModel field } slot)
                continue;
            if (field.Pointer != pointer || !slot.IsEffectivelyVisible)
                continue;

            Point origin = slot.TranslatePoint(new Point(0, 0), view) ?? new Point(0, 0);
            return new Rect(origin, slot.Bounds.Size);
        }
        throw new InvalidOperationException("No slot on screen for " + pointer);
    }

    private static ListFieldViewModel List(DocumentViewModel form, string pointer)
    {
        foreach (FieldViewModel field in form.Fields)
        {
            if (field.Pointer == pointer && field is ListFieldViewModel list)
                return list;
        }
        throw new InvalidOperationException("No list at " + pointer);
    }

    [Fact]
    public void Resolve_BetweenTwoRootFields_TakesTheGapBetweenThem()
    {
        _app.Run(() =>
        {
        Document document = Document.Parse("""{ "a": "1", "b": "2", "c": "3" }""");
        Form form = Show(document);

        Rect second = SlotOf(form.View, "/b");
        Point overTop = new(second.Center.X, second.Top + 2);

        Assert.True(form.View.ResolveDrop(
            overTop, form.Model.Fields[2], out FieldViewModel target, out DropEdge edge));
        Assert.Equal("/b", target.Pointer);
        Assert.Equal(DropEdge.Above, edge);
        });
    }

    // list, a group row inside it, two fields inside that group, with the row folded open
    private static (Window Window, DocumentView View, DocumentViewModel Model, Document Document) ListOfGroup()
    {
        Document document = Document.Parse("{}");
        var model = new DocumentViewModel(document) { IsDesignMode = true };
        Assert.True(model.AddFieldAt("list", "", DropEdge.Into));
        List(model, "/list").AddItem(FieldKind.Object);
        Assert.True(model.AddFieldAt("text", "/list/0", DropEdge.Into));
        Assert.True(model.AddFieldAt("number", "/list/0", DropEdge.Into));

        var view = new DocumentView { DataContext = model };
        var window = new Window { Content = view, Width = 900, Height = 1400 };
        window.Show();
        Dispatcher.UIThread.RunJobs();
        window.UpdateLayout();

        List(model, "/list").IsExpanded = true;
        foreach (FieldViewModel row in List(model, "/list").Children)
        {
            row.IsOpen = true;
        }
        Dispatcher.UIThread.RunJobs();
        window.UpdateLayout();
        return (window, view, model, document);
    }

    [Fact]
    public void Resolve_InsideAGroupRowOfAList_StaysInsideThatRow()
    {
        _app.Run(() =>
        {
            var form = ListOfGroup();
            FieldViewModel first = List(form.Model, "/list").Children[0].Children[0];
            FieldViewModel second = List(form.Model, "/list").Children[0].Children[1];

            Rect firstSlot = SlotOf(form.View, first.Pointer);
            Point overTop = new(firstSlot.Center.X, firstSlot.Top + 2);

            Assert.True(form.View.ResolveDrop(
                overTop, second, out FieldViewModel target, out DropEdge edge));
            Assert.Equal(first.Pointer, target.Pointer);
            Assert.Equal(DropEdge.Above, edge);
        });
    }

    [Fact]
    public void Resolve_OverTheRowItself_KeepsBothFieldsInTheRow()
    {
        // inside the row is a reorder, so nothing leaves it
        _app.Run(() =>
        {
            var form = ListOfGroup();
            FieldViewModel second = List(form.Model, "/list").Children[0].Children[1];
            Rect firstSlot = SlotOf(form.View, List(form.Model, "/list").Children[0].Children[0].Pointer);

            Assert.True(form.View.ResolveDrop(
                new Point(firstSlot.Center.X, firstSlot.Top + 2),
                second, out FieldViewModel target, out DropEdge edge));

            var replay = ListOfGroup();
            FieldViewModel dragged = List(replay.Model, "/list").Children[0].Children[1];
            Assert.True(replay.Model.MoveFieldTo(dragged.Pointer, target.Pointer, edge));

            JsonPointer.TryResolve(replay.Document.Root, "/list/0", out JsonNode? row);
            Assert.Equal(2, Assert.IsType<JsonObject>(row).Count);
        });
    }

    [Fact]
    public void Resolve_AnywhereOnTheForm_NeverOffersADropThatEatsTheGroupRow()
    {
        // one point on the form answering wrongly is enough to lose the row, and only a sweep
        // over the whole form finds which one
        _app.Run(() =>
        {
            var form = ListOfGroup();
            FieldViewModel second = List(form.Model, "/list").Children[0].Children[1];

            var offers = new SortedSet<string>(StringComparer.Ordinal);
            for (double y = 0; y < form.View.Bounds.Height; y += 3)
            {
                for (double x = 20; x < form.View.Bounds.Width; x += 60)
                {
                    if (!form.View.ResolveDrop(
                            new Point(x, y), second, out FieldViewModel target, out DropEdge edge))
                    {
                        continue;
                    }
                    offers.Add(target.Pointer + " " + edge);
                }
            }

            Assert.NotEmpty(offers);

            // every offer is replayed on a document of its own, so one bad answer cannot hide
            // behind a good one
            var broken = new List<string>();
            foreach (string offer in offers)
            {
                string[] parts = offer.Split(' ');
                var replay = ListOfGroup();
                replay.Model.MoveFieldTo(second.Pointer, parts[0], Enum.Parse<DropEdge>(parts[1]));

                // a drop beside the list moves the field out to the root, which is a real move.
                // what may never happen is the row itself being replaced by what it held.
                JsonPointer.TryResolve(replay.Document.Root, "/list", out JsonNode? list);
                JsonPointer.TryResolve(replay.Document.Root, "/list/0", out JsonNode? row);
                if (list is not JsonArray rows || rows.Count != 1 || row is not JsonObject)
                    broken.Add(offer + " -> " + replay.Document.Root.ToJsonString());
                replay.Window.Close();
            }

            Assert.Empty(broken);
        });
    }
}