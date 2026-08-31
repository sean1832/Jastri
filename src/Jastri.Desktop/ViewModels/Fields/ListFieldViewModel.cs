using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Globalization;
using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels.Fields;

/// <summary>
/// An array shown as rows that can be added, removed, and reordered.
/// </summary>
public sealed class ListFieldViewModel : FieldViewModel, IDisposable
{
    // How many rows may hold one another on one page. Indent stops growing past the third level,
    // so a fourth row folded open inside the third reads as a flat wall of fields.
    private const int MaxRowDepth = 3;

    private readonly ObservableCollection<FieldViewModel> _items = [];
    private readonly ISet<string> _openFolds;
    private bool _isExpanded;
    private FieldViewModel? _selectedItem;
    private readonly int _depth;

    /// <inheritdoc/>
    public override IReadOnlyList<FieldViewModel> Children => _items;

    /// <inheritdoc/>
    protected override bool HostsFields => true;

    /// <summary>
    /// True when the rows are objects, so the list shows bars that open a detail pane.
    /// </summary>
    public bool IsObjectList => Schema.Items?.Kind == FieldKind.Object;

    /// <summary>
    /// True when a picked row folds open under its bar, because a second split pane will not fit.
    /// </summary>
    public bool FoldsRows => IsObjectList && _depth > 0;

    /// <summary>
    /// How many rows deep the rows of this list sit on this page. One at the top of a page.
    /// </summary>
    public int RowDepth => _depth + 1;

    /// <summary>
    /// True when no row can fold open here, so a bar dives into its row instead.
    /// </summary>
    public bool IsTooDeep => FoldsRows && RowDepth > MaxRowDepth;

    /// <summary>
    /// The line above bars that cannot fold open, empty when they can.
    /// </summary>
    public string DepthNotice
    {
        get
        {
            if (!IsTooDeep)
                return "";
            return $"{RowDepth} rows deep. A row opens on its own page.";
        }
    }

    /// <summary>
    /// True when the list shows one row template instead of its rows.
    /// </summary>
    /// <remarks>Every row shares one shape, so design mode shows the shape once and no data.</remarks>
    public bool ShowTemplate => IsObjectList && IsDesignMode;

    /// <summary>
    /// The row whose fields stand for the shape every row shares, or null when there is none.
    /// </summary>
    public GroupFieldViewModel? TemplateRow
    {
        get
        {
            if (!ShowTemplate || _items.Count == 0)
                return null;
            return _items[0] as GroupFieldViewModel;
        }
    }

    /// <summary>
    /// True when the list has no row for its shape to be read from.
    /// </summary>
    public bool NeedsRow => ShowTemplate && TemplateRow is null;

    /// <summary>
    /// True when the list shows bars a row folds open under, or dives from when it is too deep.
    /// </summary>
    public bool ShowBars => FoldsRows && !ShowTemplate;

    /// <summary>
    /// True when a picked row folds open here.
    /// </summary>
    public bool CanFold => ShowBars && !IsTooDeep;

    /// <summary>
    /// True when an object row is open, so the list shows the split view.
    /// </summary>
    public bool IsSplit => IsObjectList && !FoldsRows && !ShowTemplate && _selectedItem is not null;

    /// <summary>
    /// True when no object row is open, so the list shows full-width bars.
    /// </summary>
    public bool ShowOverview => IsObjectList && !FoldsRows && !ShowTemplate && _selectedItem is null;

    /// <summary>
    /// The number of rows.
    /// </summary>
    public int ItemCount => _items.Count;
    
    /// <summary>
    /// Creates a list bound to one pointer and builds a field for every element.
    /// </summary>
    /// <param name="document">The document the list reads and writes.</param>
    /// <param name="schema">The rules for the list.</param>
    /// <param name="pointer">The JSON Pointer of the array.</param>
    /// <param name="openFolds">The pointers of the containers and rows the user left open.</param>
    /// <param name="depth">How many object list rows on this page hold the list.</param>
    public ListFieldViewModel(Document document, FieldSchema schema, string pointer, ISet<string> openFolds, int depth)
        : base(document, schema, pointer)
    {
        _depth = depth;
        _openFolds = openFolds;
        _isExpanded = openFolds.Contains(pointer);
        if (!JsonPointer.TryResolve(document.Root, pointer, out _))
            Write(new JsonArray());

        BuildItems();
    }

    /// <inheritdoc/>
    protected override void OnDesignModeChanged()
    {
        RaisePropertyChanged(nameof(ShowTemplate));
        RaisePropertyChanged(nameof(TemplateRow));
        RaisePropertyChanged(nameof(NeedsRow));
        RaisePropertyChanged(nameof(ShowBars));
        RaisePropertyChanged(nameof(CanFold));
        RaisePropertyChanged(nameof(IsSplit));
        RaisePropertyChanged(nameof(ShowOverview));
    }

    /// <summary>True when the list is open.</summary>
    public bool IsExpanded
    {
        get => _isExpanded;
        set
        {
            if (_isExpanded == value)
                return;
            _isExpanded = value;
            if (value)
                _openFolds.Add(Pointer);
            else
                _openFolds.Remove(Pointer);
            RaisePropertyChanged();
        }
    }

    /// <summary>The row the list is showing the fields of, or null when none is open.</summary>
    /// <remarks>One row is open at a time, in the split pane and in a fold alike.</remarks>
    public FieldViewModel? SelectedItem
    {
        get => _selectedItem;
        set
        {
            if (_selectedItem == value)
                return;

            if (_selectedItem is GroupFieldViewModel closing)
                closing.IsOpen = false;
            if (_selectedItem is not null)
                _openFolds.Remove(_selectedItem.Pointer);
            
            _selectedItem = value;

            // the bar folds open only where a fold fits. deeper, the pick still marks the row.
            if (CanFold && value is GroupFieldViewModel opening)
                opening.IsOpen = true;

            RaisePropertyChanged();
            RaisePropertyChanged(nameof(IsSplit));
            RaisePropertyChanged(nameof(ShowOverview));
        }
    }

    /// <summary>True when the list holds at least one row.</summary>
    public bool HasItems => _items.Count > 0;

    /// <summary>True when the schema says what an element looks like, so a row can be added.</summary>
    public bool CanAdd => Schema.Items is not null;

    /// <summary>
    /// Appends one row, using the schema default when there is one.
    /// </summary>
    public void AddItem()
    {
        if (Schema.Items is null)
            return;

        Document.Insert(JsonPointer.Child(Pointer, "-"), NewItem(Schema.Items));
    }

    /// <summary>
    /// Removes one row.
    /// </summary>
    /// <param name="item">The field shown in the row.</param>
    public void RemoveItem(FieldViewModel item)
    {
        Document.Remove(item.Pointer);
    }

    /// <summary>
    /// Swaps a row with the one above it.
    /// </summary>
    /// <param name="item">The field shown in the row.</param>
    /// <returns>The slot the value landed on, or -1 when it could not move.</returns>
    public int MoveItemUp(FieldViewModel item)
    {
        return MoveItem(item, -1);
    }

    /// <summary>
    /// Swaps a row with the one below it.
    /// </summary>
    /// <param name="item">The field shown in the row.</param>
    /// <returns>The slot the value landed on, or -1 when it could not move.</returns>
    public int MoveItemDown(FieldViewModel item)
    {
        return MoveItem(item, 1);
    }

    /// <inheritdoc/>
    public override void RefreshValue()
    {
        BuildItems();
    }

    /// <summary>
    /// Does nothing. Validate on an array returns its rows' errors, and each row shows its own.
    /// </summary>
    public override void RefreshError()
    {
    }

    /// <summary>
    /// Releases every field in the list.
    /// </summary>
    public void Dispose()
    {
        DisposeItems();
    }

    // ----------------HELPERS----------------

    // A row's pointer is its index, so a kept row stays correct as long as its index does. Trimming
    // and appending at the tail leaves every other row untouched, which keeps its fold state and
    // keeps the scroll where the user left it.
    private void BuildItems()
    {
        FieldSchema? items = Schema.Items;
        int count = 0;
        if (items is not null && JsonPointer.Resolve(Document.Root, Pointer) is JsonArray array)
            count = array.Count;

        while (_items.Count > count)
        {
            FieldViewModel last = _items[^1];
            _items.RemoveAt(_items.Count - 1);
            if (last is IDisposable disposable)
                disposable.Dispose();
        }

        for (int index = 0; index < count && items is not null; index++)
        {
            if (index < _items.Count)
            {
                _items[index].RefreshValue();
                _items[index].RefreshError();
                continue;
            }

            string pointer = JsonPointer.Child(Pointer, index.ToString(CultureInfo.InvariantCulture));
            // a row of objects is a level of its own, so what it holds counts one deeper
            int depth = _depth;
            if (IsObjectList)
                depth++;

            FieldViewModel? field = FieldFactory.Create(Document, items, pointer, _openFolds, depth);
            if (field is null)
                continue;

            field.IsInline = items.Kind != FieldKind.Object; // object kind cannot be inline
            field.RefreshError();
            _items.Add(field);
        }

        // the open row only closes when it is gone, and then the last row takes its place
        if (_selectedItem is not null && !_items.Contains(_selectedItem))
        {
            if (_items.Count > 0)
                SelectedItem = _items[^1];
            else
                SelectedItem = null;
        }
        
        // a rebuilt list starts with no row picked, so the row the user left open is picked again
        if (_selectedItem is null)
        {
            foreach (FieldViewModel item in _items)
            {
                if (_openFolds.Contains(item.Pointer))
                {
                    SelectedItem = item;
                    break;
                }
            }
        }

        RaisePropertyChanged(nameof(HasItems));
        RaisePropertyChanged(nameof(ItemCount));
        RaisePropertyChanged(nameof(TemplateRow));
        RaisePropertyChanged(nameof(NeedsRow));
    }

    private void DisposeItems()
    {
        foreach (FieldViewModel item in _items)
        {
            if (item is IDisposable disposable)
                disposable.Dispose();
        }
    }

    private int MoveItem(FieldViewModel item, int offset)
    {
        if (!TryReadIndex(item.Pointer, out int index))
            return -1;
        if (JsonPointer.Resolve(Document.Root, Pointer) is not JsonArray array)
            return -1;

        int slot = index + offset;
        if (slot < 0 || slot >= array.Count)
            return -1;

        bool wasOpen = ReferenceEquals(_selectedItem, item);
        Document.Move(item.Pointer, JsonPointer.Child(Pointer, slot.ToString(CultureInfo.InvariantCulture)));

        // a row stays on its slot while the value walks to another one, so the open row follows the value
        if (wasOpen && slot < _items.Count)
            SelectedItem = _items[slot];

        return slot;
    }

    // The pointer carries the position, so no row has to track an index of its own.
    private static bool TryReadIndex(string pointer, out int index)
    {
        index = 0;
        int cut = pointer.LastIndexOf('/');
        if (cut < 0)
            return false;
        return int.TryParse(pointer.AsSpan(cut + 1), NumberStyles.None, CultureInfo.InvariantCulture, out index);
    }

    // A new row starts from the schema default, or from the blank value of its kind.
    private static JsonNode? NewItem(FieldSchema items)
    {
        if (items.Default is not null)
            return items.Default.DeepClone();

        switch (items.Kind)
        {
            case FieldKind.String:
                return "";
            case FieldKind.Integer:
                return 0;
            case FieldKind.Number:
                return 0d;
            case FieldKind.Boolean:
                return false;
            case FieldKind.Object:
                return new JsonObject();
            case FieldKind.Array:
                return new JsonArray();
            default:
                throw new InvalidOperationException($"Unknown field kind: {items.Kind}");
        }
    }
}
