using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.VisualTree;
using Jastri.Desktop.ViewModels;


namespace Jastri.Desktop.Views.Fields;

public partial class DocumentView : UserControl
{
    // An application format, so nothing outside Jastri can drop a field pointer on us.
    private static readonly DataFormat<string> FieldFormat =
        DataFormat.CreateStringApplicationFormat("jastri-field");

    public DocumentView()
    {
        InitializeComponent();
        AddHandler(PointerPressedEvent, OnFieldPressed, RoutingStrategies.Tunnel);
        AddHandler(DragDrop.DragOverEvent, OnDragOver);
        AddHandler(DragDrop.DropEvent, OnDrop);
        AddHandler(DragDrop.DragLeaveEvent, OnDragLeave);
        DragDrop.SetAllowDrop(this, true);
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
    private async void OnFieldPressed(object? sender, PointerPressedEventArgs e)
    {
        if (DataContext is not DocumentViewModel form)
            return;

        Visual? visual = FieldVisual(e.Source);
        if (visual?.DataContext is not FieldViewModel field)
            return;

        form.SelectField(field.Pointer);
        if (!form.IsDesignMode || !e.GetCurrentPoint(this).Properties.IsLeftButtonPressed)
            return;

        var transfer = new DataTransfer();
        transfer.Add(DataTransferItem.Create(FieldFormat, field.Pointer));
        await DragDrop.DoDragDropAsync(e, transfer, DragDropEffects.Move);
    }

    private void OnDragOver(object? sender, DragEventArgs e)
    {
        if (DataContext is not DocumentViewModel form || !form.IsDesignMode)
            return;
        if (e.DataTransfer.TryGetValue(FieldFormat) is null)
        {
            e.DragEffects = DragDropEffects.None;
            return;
        }

        e.DragEffects = DragDropEffects.Move;
        Visual? visual = FieldVisual(e.Source);
        if (visual?.DataContext is not FieldViewModel target)
        {
            form.MarkDrop("", DropEdge.None);
            return;
        }

        DropEdge edge = EdgeFor(target, e, visual);
        form.MarkDrop(target.Pointer, edge);

        // A drag hovering a folded group opens it, so its children become drop targets.
        if (edge == DropEdge.Into && target is GroupFieldViewModel group)
            group.IsExpanded = true;
    }

    private void OnDragLeave(object? sender, RoutedEventArgs e)
    {
        if (DataContext is DocumentViewModel form)
            form.MarkDrop("", DropEdge.None);
    }

    private void OnDrop(object? sender, DragEventArgs e)
    {
        if (DataContext is not DocumentViewModel form)
            return;
        if (e.DataTransfer.TryGetValue(FieldFormat) is not string fromPointer)
            return;

        Visual? visual = FieldVisual(e.Source);
        form.MarkDrop("", DropEdge.None);
        if (visual?.DataContext is not FieldViewModel target)
            return;

        e.Handled = true;
        form.MoveFieldTo(fromPointer, target.Pointer, EdgeFor(target, e, visual));
    }

    // A group takes a drop in its middle band, so a field can land inside it as well as beside it.
    private static DropEdge EdgeFor(FieldViewModel target, DragEventArgs e, Visual visual)
    {
        double height = visual.Bounds.Height;
        if (height <= 0)
            return DropEdge.Above;

        double ratio = e.GetPosition(visual).Y / height;
        if (target is GroupFieldViewModel)
        {
            if (ratio < 0.25)
                return DropEdge.Above;
            if (ratio > 0.75)
                return DropEdge.Below;
            return DropEdge.Into;
        }

        if (ratio < 0.5)
            return DropEdge.Above;
        return DropEdge.Below;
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
