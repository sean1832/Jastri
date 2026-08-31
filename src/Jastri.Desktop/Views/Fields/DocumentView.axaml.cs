using System;
using System.Collections.Generic;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Threading;
using Avalonia.VisualTree;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Desktop.Views.Fields;

/// <summary>The form for one document, and the drag that rearranges it in design mode.</summary>
/// <remarks>
/// A drag reads the form as a flat list of field bounds and answers by geometry, so every
/// point resolves to a slot. The drop line is one overlay, so showing it never moves the form.
/// </remarks>
public partial class DocumentView : UserControl
{
    // An application format, so nothing outside Jastri can drop a field pointer on us.
    private static readonly DataFormat<string> FieldFormat =
        DataFormat.CreateStringApplicationFormat("jastri-field");

    /// <summary>What a palette drag carries. The name of the shape to make, not a field to move.</summary>
    /// <remarks>Held here because this view is the drop target, and the palette writes to match.</remarks>
    internal static readonly DataFormat<string> TemplateFormat =
        DataFormat.CreateStringApplicationFormat("jastri-template");

    // A group folded by hand opens on a hold, so a drag passing over it is left alone.
    private static readonly TimeSpan OpenDelay = TimeSpan.FromMilliseconds(450);

    private void OnRemoveKey(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not FieldViewModel field)
            return;
        if (DataContext is not DocumentViewModel form)
            return;
        form.RemoveFieldAt(field.Pointer);
    }

    // The page holds the root object, so the control writes through the page pointer.
    private void OnAddKeyHere(object? sender, RoutedEventArgs e)
    {
        if (sender is not MenuItem item || item.Tag is not string template)
            return;
        if (DataContext is not DocumentViewModel form)
            return;
        form.AddKey(form.CurrentPointer, template);
    }

    // The gap the form leaves between fields. Half of it puts the line midway.
    private const double SlotGap = 15;

    // A group keeps its outer band for the parent, so a drop beside a group stays easy.
    private const double GroupBand = 8;

    // A group body reaches past its last child, so its padding still drops at the end.
    private const double BodyReach = 8;

    // A stack reaches beside its column, so a drop left or right of a field still lands.
    private const double ColumnReach = 14;

    // How far the pointer travels before a press becomes a drag rather than a click.
    private const double DragThreshold = 4;

    // One field on the form and where it sits, in this view's coordinates.
    private readonly record struct Slot(FieldViewModel Field, FieldViewModel? Parent, Rect Bounds, int Depth);

    // What the drag points at. Held so a mouse move that changes nothing redraws nothing.
    // IntoForm names the shown object itself, which a form with no fields has no slot for.
    private readonly record struct Drop(
        FieldViewModel? Target,
        DropEdge Edge,
        string? Refusal,
        bool IntoForm = false);

    private readonly List<Slot> _slots = [];
    private readonly List<Slot> _deepestFirst = [];
    private readonly DispatcherTimer _openTimer;
    private FieldViewModel? _dragged;
    private GroupFieldViewModel? _hovered;
    private Drop _marked;
    private FieldViewModel? _pressed;
    private Point _pressPoint;

    // A clear of the marks waiting on the next drag over.
    private readonly DispatcherTimer _leaveTimer;

    // The press that starts a drag. Avalonia takes the pressed args, not the move that follows.
    private PointerPressedEventArgs? _pressArgs;

    public DocumentView()
    {
        InitializeComponent();
        AddHandler(PointerPressedEvent, OnFieldPressed, RoutingStrategies.Tunnel);
        AddHandler(PointerMovedEvent, OnFieldMoved, RoutingStrategies.Tunnel);
        AddHandler(PointerReleasedEvent, OnFieldReleased, RoutingStrategies.Tunnel);
        AddHandler(DragDrop.DragEnterEvent, OnDragEnter);
        AddHandler(DragDrop.DragOverEvent, OnDragOver);
        AddHandler(DragDrop.DropEvent, OnDrop);
        AddHandler(DragDrop.DragLeaveEvent, OnDragLeave);
        DragDrop.SetAllowDrop(this, true);

        _openTimer = new DispatcherTimer { Interval = OpenDelay };
        _openTimer.Tick += OnOpenTick;
        _leaveTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(100) };
        _leaveTimer.Tick += OnLeaveTick;
    }

    // The step back up takes the page above this one.
    private void OnGoUp(object? sender, RoutedEventArgs e)
    {
        if (DataContext is DocumentViewModel form)
            form.GoUp();
    }

    // A crumb jumps the form back up the path.
    private void OnCrumbClick(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not CrumbViewModel crumb)
            return;
        if (DataContext is DocumentViewModel form)
            form.ZoomTo(crumb.Pointer);
    }

    // Tunnel, so a click that lands on an input still names the field that input belongs to.
    private void OnFieldPressed(object? sender, PointerPressedEventArgs e)
    {
        if (DataContext is not DocumentViewModel form)
            return;

        Visual? visual = FieldVisual(e.Source);
        if (visual?.DataContext is not FieldViewModel field)
            return;

        form.SelectField(field.Pointer);
        if (!form.IsDesignMode || !form.CanDragField(field.Pointer))
            return;
        if (!e.GetCurrentPoint(this).Properties.IsLeftButtonPressed)
            return;

        // Held, not dragged. A drag started on the press would eat the click, and a row bar,
        // a group header and every button inside a field would stop answering.
        _pressed = field;
        _pressArgs = e;
        _pressPoint = e.GetPosition(this);
    }

    private void OnFieldReleased(object? sender, PointerReleasedEventArgs e)
    {
        _pressed = null;
        _pressArgs = null;
    }

    private async void OnFieldMoved(object? sender, PointerEventArgs e)
    {
        if (_pressed is null || _pressArgs is null || DataContext is not DocumentViewModel form)
            return;
        if (!e.GetCurrentPoint(this).Properties.IsLeftButtonPressed)
        {
            _pressed = null;
            _pressArgs = null;
            return;
        }

        Point point = e.GetPosition(this);
        if (Math.Abs(point.X - _pressPoint.X) < DragThreshold
            && Math.Abs(point.Y - _pressPoint.Y) < DragThreshold)
        {
            return;
        }

        FieldViewModel field = _pressed;
        PointerPressedEventArgs press = _pressArgs;
        _pressed = null;
        _pressArgs = null;

        var transfer = new DataTransfer();
        transfer.Add(DataTransferItem.Create(FieldFormat, field.Pointer));
        _dragged = field;
        // Not folded into ClearMarks. A pointer that wanders off the form clears the marks, and
        // the field being carried is still being carried.
        form.MarkDragged(field.Pointer);
        // Read once. Nothing on the form moves during a drag except a group opening, and a
        // reading per mouse move would answer from a layout the drag itself had not settled.
        CollectSlots();
        try
        {
            await DragDrop.DoDragDropAsync(press, transfer, DragDropEffects.Move);
        }
        finally
        {
            _dragged = null;
            form.MarkDragged("");
            ClearMarks(form);
        }
    }

    // A palette drag starts outside this form, so the slots are read as it arrives.
    private void OnDragEnter(object? sender, DragEventArgs e)
    {
        if (_dragged is null && e.DataTransfer.TryGetValue(TemplateFormat) is not null)
            CollectSlots();
    }

    private void OnDragOver(object? sender, DragEventArgs e)
    {
        if (DataContext is not DocumentViewModel form)
            return;

        _leaveTimer.Stop();

        string? template = e.DataTransfer.TryGetValue(TemplateFormat);
        if (template is null && (_dragged is null || e.DataTransfer.TryGetValue(FieldFormat) is null))
        {
            e.DragEffects = DragDropEffects.None;
            return;
        }

        // A form with no fields has nothing to land beside, so a new field lands in the object
        // the form is showing. Without this a brand new file refuses every palette drag.
        if (template is not null && form.Fields.Count == 0)
        {
            MarkFormDrop(e, form);
            return;
        }

        if (!Resolve(e.GetPosition(this), out FieldViewModel target, out DropEdge edge))
        {
            e.DragEffects = DragDropEffects.None;
            Mark(form, default);
            return;
        }

        string? refusal = template is null
            ? form.DropRefusal(_dragged!.Pointer, target.Pointer, edge)
            : form.AddRefusal(target.Pointer, edge);
        if (refusal is not null)
        {
            e.DragEffects = DragDropEffects.None;
            Mark(form, new Drop(null, DropEdge.None, refusal));
            return;
        }

        e.DragEffects = template is null ? DragDropEffects.Move : DragDropEffects.Copy;
        Mark(form, new Drop(target, edge, null));
    }

    // The answer a form with no fields gives a palette drag. The shown object takes the field.
    private void MarkFormDrop(DragEventArgs e, DocumentViewModel form)
    {
        string? refusal = form.AddRefusal(form.CurrentPointer, DropEdge.Into);
        if (refusal is not null)
        {
            e.DragEffects = DragDropEffects.None;
            Mark(form, new Drop(null, DropEdge.None, refusal));
            return;
        }

        e.DragEffects = DragDropEffects.Copy;
        Mark(form, new Drop(null, DropEdge.None, null, true));
    }

    // Avalonia leaves and re-enters whenever the visual under the pointer changes, so the clear
    // waits out the timer and the next drag over cancels it.
    private void OnDragLeave(object? sender, RoutedEventArgs e)
    {
        _leaveTimer.Start();
    }

    private void OnLeaveTick(object? sender, EventArgs e)
    {
        _leaveTimer.Stop();
        if (DataContext is DocumentViewModel form)
            ClearMarks(form);
    }

    private void OnDrop(object? sender, DragEventArgs e)
    {
        if (DataContext is not DocumentViewModel form)
            return;

        string? template = e.DataTransfer.TryGetValue(TemplateFormat);
        string? fromPointer = _dragged is null ? null : e.DataTransfer.TryGetValue(FieldFormat);
        if (template is null && fromPointer is null)
            return;

        if (template is not null && form.Fields.Count == 0)
        {
            ClearMarks(form);
            e.Handled = true;
            form.AddFieldAt(template, form.CurrentPointer, DropEdge.Into);
            return;
        }

        bool found = Resolve(e.GetPosition(this), out FieldViewModel target, out DropEdge edge);
        ClearMarks(form);
        if (!found)
            return;

        e.Handled = true;
        if (template is not null)
        {
            form.AddFieldAt(template, target.Pointer, edge);
            return;
        }
        form.MoveFieldTo(fromPointer!, target.Pointer, edge);
    }

    // ----------------HIT TESTING----------------

    /// <summary>Reads the form and answers where a drag carrying one field would land.</summary>
    /// <param name="point">A point in this view.</param>
    /// <param name="dragged">The field being carried, or null for a palette drag.</param>
    /// <param name="target">The field the drop lands on.</param>
    /// <param name="edge">Which slot it takes.</param>
    /// <returns>True when the point resolves to a slot.</returns>
    /// <remarks>
    /// The drop geometry is the whole of the drag, and a headless test cannot raise a drag the
    /// platform owns. This is how that geometry is read under test.
    /// </remarks>
    internal bool ResolveDrop(Point point, FieldViewModel? dragged, out FieldViewModel target, out DropEdge edge)
    {
        _dragged = dragged;
        CollectSlots();
        return Resolve(point, out target, out edge);
    }

    // Every point in the form resolves to a slot, so a drag never finds a dead zone.
    private bool Resolve(Point point, out FieldViewModel target, out DropEdge edge)
    {
        target = null!;
        edge = DropEdge.None;

        foreach (Slot slot in _deepestFirst)
        {
            // a palette drop anywhere on a block list lands in its row template, which is the one
            // object the rows are read from. The list itself is an array and takes no key.
            if (_dragged is null && slot.Field is ListFieldViewModel { TemplateRow: not null } list
                                 && slot.Bounds.Deflate(new Thickness(0, GroupBand)).Contains(point))
            {
                target = list.TemplateRow;
                edge = DropEdge.Into;
                return true;
            }
            
            // a list holds rows rather than keys, so a point over one falls through to the form
            // around it and the drop lands beside the list
            if (slot.Field is not GroupFieldViewModel group || InsideDragged(group))
                continue;

            List<Slot> children = ChildrenOf(group);
            if (children.Count > 0 && Body(children).Contains(point))
                return SlotIn(children, point.Y, out target, out edge);
            if (!slot.Bounds.Deflate(new Thickness(0, GroupBand)).Contains(point))
                continue;
            // a field already last in this group is where an Into drop would put it
            if (children.Count > 0 && ReferenceEquals(children[^1].Field, _dragged))
                return false;

            target = group;
            edge = DropEdge.Into;
            return true;
        }

        // the root form is the floor, so a point outside every group still lands
        return SlotIn(ChildrenOf(null), point.Y, out target, out edge);
    }

    // The gap nearest the pointer. The slot the dragged field already holds is not a drop.
    private bool SlotIn(List<Slot> children, double y, out FieldViewModel target, out DropEdge edge)
    {
        target = null!;
        edge = DropEdge.None;
        if (children.Count == 0)
            return false;

        int gap = children.Count;
        for (int index = 0; index < children.Count; index++)
        {
            if (y >= children[index].Bounds.Center.Y)
                continue;
            gap = index;
            break;
        }

        int held = IndexOf(children, _dragged);
        if (held >= 0 && (gap == held || gap == held + 1))
            return false;

        if (gap == children.Count)
        {
            target = children[^1].Field;
            edge = DropEdge.Below;
            return true;
        }
        target = children[gap].Field;
        edge = DropEdge.Above;
        return true;
    }

    // ----------------MARKS----------------

    private void Mark(DocumentViewModel form, Drop drop)
    {
        if (drop == _marked)
            return;
        _marked = drop;
        form.ShowNotice(drop.Refusal ?? "");

        if (drop.IntoForm)
        {
            form.MarkDropTarget("");
            Hover(null);
            ShowFormLine(form);
            return;
        }

        if (drop.Target is null)
        {
            DropMark.IsVisible = false;
            form.MarkDropTarget("");
            Hover(null);
            return;
        }

        if (drop.Edge == DropEdge.Into)
        {
            DropMark.IsVisible = false;
            form.MarkDropTarget(drop.Target.Pointer);
            Hover(drop.Target as GroupFieldViewModel);
            return;
        }

        form.MarkDropTarget("");
        Hover(null);
        ShowLine(drop.Target, drop.Edge);
    }

    private void ShowLine(FieldViewModel target, DropEdge edge)
    {
        FieldViewModel? parent = ParentOf(target);
        List<Slot> siblings = ChildrenOf(parent);
        int index = IndexOf(siblings, target);
        if (index < 0)
            return;

        Rect bounds = siblings[index].Bounds;
        double y = edge == DropEdge.Above ? bounds.Top - SlotGap / 2 : bounds.Bottom + SlotGap / 2;
        Rect extent = Extent(siblings);

        // The mark carries the line and the pill together, so the gap it names moves in one write.
        // Width and left rarely change, and Avalonia drops a write of the value already held.
        DropPillText.Text = parent is null ? "/" : parent.Pointer;
        DropMark.Width = extent.Width;
        Canvas.SetLeft(DropMark, extent.Left);
        Canvas.SetTop(DropMark, y - DropMark.Height / 2);
        DropMark.IsVisible = true;
    }

    // The line for a form with no fields. Nothing is there to sit beside, so it marks the top of
    // the empty field area.
    private void ShowFormLine(DocumentViewModel form)
    {
        Point origin = FieldList.TranslatePoint(new Point(0, 0), this) ?? new Point(0, 0);
        DropPillText.Text = form.CurrentPointer.Length == 0 ? "/" : form.CurrentPointer;
        DropMark.Width = FieldList.Bounds.Width;
        Canvas.SetLeft(DropMark, origin.X);
        Canvas.SetTop(DropMark, origin.Y - DropMark.Height / 2);
        DropMark.IsVisible = true;
    }

    private void ClearMarks(DocumentViewModel form)
    {
        Mark(form, default);
    }

    private void Hover(GroupFieldViewModel? group)
    {
        if (ReferenceEquals(_hovered, group))
            return;
        _hovered = group;
        _openTimer.Stop();
        if (group is not null && !group.IsExpanded)
            _openTimer.Start();
    }

    private void OnOpenTick(object? sender, EventArgs e)
    {
        _openTimer.Stop();
        if (_hovered is null)
            return;
        _hovered.IsExpanded = true;
        // The children of the group only have bounds once the form has laid out around them.
        Dispatcher.UIThread.Post(CollectSlots, DispatcherPriority.Loaded);
    }

    // ----------------THE FORM AS SLOTS----------------

    private void CollectSlots()
    {
        // bounds are read straight from the tree, so a layout still pending would be taken as
        // settled. Pressing a field swaps the settings panel, which is exactly that case.
        UpdateLayout();

        _slots.Clear();
        Collect(this, null, 0);

        // Deepest first, so an inner group answers before the group holding it.
        _deepestFirst.Clear();
        for (int depth = MaxDepth(); depth >= 0; depth--)
        {
            foreach (Slot slot in _slots)
            {
                if (slot.Depth == depth)
                    _deepestFirst.Add(slot);
            }
        }
    }

    private void Collect(Visual node, FieldViewModel? parent, int depth)
    {
        foreach (Visual child in node.GetVisualChildren())
        {
            // one field draws twice, once for a row and once for a page, and the copy that is
            // not on screen is hidden rather than removed. It carries the same view models, so
            // a walk into it files the same fields again under the wrong parent and at bounds
            // that are nowhere on the form.
            if (!child.IsEffectivelyVisible)
                continue;

            if (child is not FieldSlot { DataContext: FieldViewModel field } slot)
            {
                Collect(child, parent, depth);
                continue;
            }

            Point origin = slot.TranslatePoint(new Point(0, 0), this) ?? new Point(0, 0);
            _slots.Add(new Slot(field, parent, new Rect(origin, slot.Bounds.Size), depth));
            Collect(child, field, depth + 1);
        }
    }

    private int MaxDepth()
    {
        int max = 0;
        foreach (Slot slot in _slots)
        {
            if (slot.Depth > max)
                max = slot.Depth;
        }
        return max;
    }

    private List<Slot> ChildrenOf(FieldViewModel? parent)
    {
        List<Slot> children = [];
        foreach (Slot slot in _slots)
        {
            if (ReferenceEquals(slot.Parent, parent))
                children.Add(slot);
        }
        return children;
    }

    private FieldViewModel? ParentOf(FieldViewModel field)
    {
        foreach (Slot slot in _slots)
        {
            if (ReferenceEquals(slot.Field, field))
                return slot.Parent;
        }
        return null;
    }

    // A group cannot take a drop from inside the unit being dragged.
    private bool InsideDragged(FieldViewModel field)
    {
        if (_dragged is null)
            return false;
        for (FieldViewModel? node = field; node is not null; node = ParentOf(node))
        {
            if (ReferenceEquals(node, _dragged))
                return true;
        }
        return false;
    }

    private static int IndexOf(List<Slot> slots, FieldViewModel? field)
    {
        for (int index = 0; index < slots.Count; index++)
        {
            if (ReferenceEquals(slots[index].Field, field))
                return index;
        }
        return -1;
    }

    private static Rect Extent(List<Slot> slots)
    {
        Rect extent = slots[0].Bounds;
        for (int index = 1; index < slots.Count; index++)
        {
            extent = extent.Union(slots[index].Bounds);
        }
        return extent;
    }

    // The area a group's children answer for. Generous, so the padding around them still lands.
    private static Rect Body(List<Slot> children)
    {
        return Extent(children).Inflate(new Thickness(ColumnReach, 0, ColumnReach, BodyReach));
    }

    private static Visual? FieldVisual(object? source)
    {
        for (Visual? node = source as Visual; node is not null; node = node.GetVisualParent())
        {
            if (node is StyledElement { DataContext: FieldViewModel })
                return node;
        }
        return null;
    }
}
