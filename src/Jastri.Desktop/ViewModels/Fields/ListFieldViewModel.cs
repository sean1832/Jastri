using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Globalization;
using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels.Fields;

/// <summary>
/// One branch a row of a tagged list may take.
/// </summary>
/// <param name="Label">The name the add control shows.</param>
/// <param name="Tag">The value the row pins its tag key to.</param>
public readonly record struct ListBranch(string Label, string Tag);

/// <summary>
/// An array shown as rows that can be added, removed, and reordered.
/// </summary>
/// <remarks>
/// Every row is one bar. A row holding a value draws its editor, and a row holding other fields
/// draws a name and folds open. The list never branches on the kind of its items.
/// </remarks>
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

    /// <inheritdoc/>
    /// <remarks>A list row has no key to be named from, so it says how much it holds.</remarks>
    public override string RowName => $"{_items.Count} items";

    /// <summary>
    /// How many rows deep the rows of this list sit on this page. One at the top of a page.
    /// </summary>
    public int RowDepth => _depth + 1;

    /// <summary>
    /// True when no row can fold open here, so a bar dives into its row instead.
    /// </summary>
    public bool IsTooDeep => RowDepth > MaxRowDepth;

    /// <summary>
    /// True when a picked row folds open under its bar.
    /// </summary>
    public bool CanFold => !IsTooDeep;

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
    /// True when the rows share one shape made of fields, so a new field can land in it.
    /// </summary>
    /// <remarks>
    /// A template stands for a shape the file declares, which every row is held to. A shape read
    /// from the data is only what the rows happen to hold today, so the rows are the truth and
    /// hiding them behind a template would take a group off the screen mid edit. A tagged list
    /// holds one shape per branch, and no one row stands for them all.
    /// </remarks>
    public bool HasRowTemplate =>
        Document.IsShapeCarried && Schema.Items?.Kind == FieldKind.Object && Schema.Items.TagKey is null;

    /// <summary>
    /// True when the list shows one row template instead of its rows.
    /// </summary>
    /// <remarks>Every row shares one shape, so design mode shows the shape once and no data.</remarks>
    public bool ShowTemplate => IsDesignMode && HasRowTemplate;

    /// <summary>
    /// True when the list shows its rows.
    /// </summary>
    public bool ShowRows => !ShowTemplate;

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
    /// <param name="depth">How many list rows on this page hold the list.</param>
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
        RaisePropertyChanged(nameof(ShowRows));
        RaisePropertyChanged(nameof(TemplateRow));
        RaisePropertyChanged(nameof(NeedsRow));
        RaisePropertyChanged(nameof(CanAddContainerRow));
        RaisePropertyChanged(nameof(CanDeclareShape));
    }

    /// <summary>True when the add control offers a row that holds other fields.</summary>
    /// <remarks>
    /// A loose list has no shape, so such a row lands empty and filling it is a key edit, which
    /// is design work. Offering it in edit mode would leave a row nothing on screen can fill.
    /// </remarks>
    public bool CanAddContainerRow => IsDesignMode;

    /// <summary>True when design mode can turn these rows into a declared shape.</summary>
    /// <remarks>Only a loose list of object rows. A list with a shape already has its template.</remarks>
    public bool CanDeclareShape
    {
        get
        {
            if (!IsDesignMode || !IsLoose || _items.Count == 0)
                return false;
            if (JsonPointer.Resolve(Document.Root, Pointer) is not JsonArray rows)
                return false;
            foreach (JsonNode? row in rows)
            {
                if (row is not JsonObject)
                    return false;
            }
            return true;
        }
    }

    /// <summary>The keys the rows can be split into branches by, in the order of the first row.</summary>
    /// <remarks>A candidate holds text in every row, and more than one value across them.</remarks>
    public IReadOnlyList<string> TagCandidates
    {
        get
        {
            if (JsonPointer.Resolve(Document.Root, Pointer) is not JsonArray rows || rows.Count == 0)
                return [];
            if (rows[0] is not JsonObject first)
                return [];

            List<string> candidates = [];
            foreach (KeyValuePair<string, JsonNode?> property in first)
            {
                if (IsTagCandidate(rows, property.Key))
                    candidates.Add(property.Key);
            }
            return candidates;
        }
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
    /// <remarks>One row is open at a time, whatever the row holds.</remarks>
    public FieldViewModel? SelectedItem
    {
        get => _selectedItem;
        set
        {
            if (_selectedItem == value)
                return;

            if (_selectedItem is not null)
            {
                _selectedItem.IsOpen = false;
                _openFolds.Remove(_selectedItem.Pointer);
            }

            _selectedItem = value;

            // a row holding a value has nothing to fold open, and no fold fits past the depth.
            // deeper, the pick still marks the row.
            if (CanFold && value is { IsContainer: true })
            {
                value.IsOpen = true;
                _openFolds.Add(value.Pointer);   // a rebuild reads this back and reopens the row
            }

            RaisePropertyChanged();
        }
    }

    /// <summary>True when the list holds at least one row.</summary>
    public bool HasItems => _items.Count > 0;

    /// <summary>True when the schema says nothing about the rows, so each row is added by kind.</summary>
    public bool IsLoose => Schema.Items is null;

    /// <summary>True when the rows share one shape per branch, so a new row is added by branch.</summary>
    public bool IsTagged => Schema.Items?.TagKey is not null;

    /// <summary>True when every row shares one shape, so a new row instantiates it.</summary>
    public bool IsShaped => Schema.Items is not null && Schema.Items.TagKey is null;

    /// <summary>The branches a new row may take, named for the add control. Empty when not tagged.</summary>
    public IReadOnlyList<ListBranch> Branches
    {
        get
        {
            if (Schema.Items?.TagKey is not { } tagKey)
                return [];

            List<ListBranch> named = new(Schema.Items.Branches.Count);
            foreach (FieldSchema branch in Schema.Items.Branches)
            {
                foreach (FieldSchema child in branch.Children)
                {
                    if (child.Key != tagKey || child.TagValue is not { } tag)
                        continue;

                    // a branch with no title of its own is named by the tag it is picked by
                    string label = branch.Label.Length > 0 ? branch.Label : tag;
                    named.Add(new ListBranch(label, tag));
                    break;
                }
            }
            return named;
        }
    }

    /// <summary>
    /// Appends one row holding every key its shape names.
    /// </summary>
    /// <remarks>Does nothing on a loose list, which has no shape to instantiate.</remarks>
    public void AddItem()
    {
        if (Schema.Items is null)
            return;

        Document.Insert(JsonPointer.Child(Pointer, "-"), Instantiate(Schema.Items));
        OpenNewRow();
    }

    /// <summary>
    /// Appends one row taking a branch of a tagged list.
    /// </summary>
    /// <param name="tag">The value the new row pins its tag key to.</param>
    /// <remarks>Does nothing on a list that is not tagged, or when the tag names no branch.</remarks>
    public void AddBranch(string tag)
    {
        if (Schema.Items?.TagKey is not { } tagKey)
            return;

        JsonObject row = new() { [tagKey] = tag };
        FieldSchema? branch = Schema.Items.FindBranch(row);
        if (branch is null)
            return;

        // a branch is a shape, so the row lands holding every key the shape names
        foreach (FieldSchema child in branch.Children)
        {
            if (child.Key == tagKey || child.IsSeparator)
                continue;
            row[child.Key] = Instantiate(child);
        }

        Document.Insert(JsonPointer.Child(Pointer, "-"), row);
        OpenNewRow();
    }

    /// <summary>
    /// Appends one row holding the blank value of a kind.
    /// </summary>
    /// <param name="kind">The kind of value the new row holds.</param>
    /// <remarks>Does nothing on a shaped list, where a row of another kind would break the shape.</remarks>
    public void AddItem(FieldKind kind)
    {
        if (Schema.Items is not null)
            return;

        Document.Insert(JsonPointer.Child(Pointer, "-"), Blank(kind));
        OpenNewRow();
    }

    // A row holding other fields lands empty, and the user added it to put something in it.
    // A row already open is work in progress, so it keeps the slot.
    private void OpenNewRow()
    {
        if (_selectedItem is not null)
            return;
        if (_items.Count == 0)
            return;
        if (_items[^1] is not { IsContainer: true })
            return;
        SelectedItem = _items[^1];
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

    // The shape of one row. A shaped list ignores the value, and a loose list reads it. Every
    // other part of the list asks this one method, so a mixed array needs no layout of its own.
    private FieldSchema ResolveItem(JsonNode? value)
    {
        if (Schema.Items is null)
            return Document.Describe(value);

        // a tagged row takes the branch its tag names. A tag naming none is still the user's
        // data, so the row is read from its own value rather than drawn as an empty shape.
        if (Schema.Items.TagKey is not null)
            return Schema.Items.FindBranch(value) ?? Document.Describe(value);

        return Schema.Items;
    }

    // A row's pointer is its index, so a kept row stays correct as long as its index does. Trimming
    // and appending at the tail leaves every other row untouched, which keeps its fold state and
    // keeps the scroll where the user left it.
    private void BuildItems()
    {
        JsonArray? array = JsonPointer.Resolve(Document.Root, Pointer) as JsonArray;
        int count = 0;
        if (array is not null)
            count = array.Count;

        while (_items.Count > count)
        {
            FieldViewModel last = _items[^1];
            _items.RemoveAt(_items.Count - 1);
            if (last is IDisposable disposable)
                disposable.Dispose();
        }

        for (int index = 0; index < count && array is not null; index++)
        {
            FieldSchema shape = ResolveItem(array[index]);

            // a loose row is read from its own value, so an edit can change what the row holds.
            // a kept row of the wrong kind would draw the old widget over the new value.
            if (index < _items.Count && _items[index].Kind == shape.Kind)
            {
                _items[index].RefreshValue();
                _items[index].RefreshError();
                continue;
            }

            while (_items.Count > index)
            {
                FieldViewModel stale = _items[^1];
                _items.RemoveAt(_items.Count - 1);
                if (stale is IDisposable spent)
                    spent.Dispose();
            }

            string pointer = JsonPointer.Child(Pointer, index.ToString(CultureInfo.InvariantCulture));
            // a row that holds other fields is a level of its own, so what it holds counts one deeper
            int depth = _depth;
            if (shape.Kind is FieldKind.Object or FieldKind.Array)
                depth++;

            FieldViewModel? field = FieldFactory.Create(Document, shape, pointer, _openFolds, depth);
            if (field is null)
                continue;

            field.IsRow = true;
            field.IsInline = shape.Kind is not (FieldKind.Object or FieldKind.Array);
            field.RefreshError();
            // a rebuild makes a fresh row, and nothing above it writes the mode again
            field.IsDesignMode = IsDesignMode;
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
        RaisePropertyChanged(nameof(RowName));
        RaisePropertyChanged(nameof(TemplateRow));
        RaisePropertyChanged(nameof(NeedsRow));
        RaisePropertyChanged(nameof(CanDeclareShape));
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

    // A tag key holds text in every row, and more than one value across them, so splitting by
    // it makes branches worth telling apart.
    private static bool IsTagCandidate(JsonArray rows, string key)
    {
        HashSet<string> values = new(StringComparer.Ordinal);
        foreach (JsonNode? row in rows)
        {
            if (row is not JsonObject rowObject)
                return false;
            if (rowObject[key] is not JsonValue value || !value.TryGetValue(out string? text))
                return false;
            values.Add(text);
        }
        return values.Count >= 2;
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

    // A new row starts from the schema default, or holds every key its shape names, all the way
    // down. A row born empty drifts from the screen: the form draws the shape, the file holds
    // { }, and the first keystroke writes one key alone. The rows then disagree, so a shape read
    // from the data is dropped mid edit and the other fields fall off the screen.
    private static JsonNode? Instantiate(FieldSchema schema)
    {
        if (schema.Default is not null)
            return schema.Default.DeepClone();

        if (schema.Kind != FieldKind.Object)
            return Blank(schema.Kind);

        JsonObject values = new();
        foreach (FieldSchema child in schema.Children)
        {
            if (child.IsSeparator)
                continue;
            values[child.Key] = Instantiate(child);
        }
        return values;
    }

    // The empty value of one kind.
    private static JsonNode? Blank(FieldKind kind)
    {
        switch (kind)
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
                throw new InvalidOperationException($"Unknown field kind: {kind}");
        }
    }
}
