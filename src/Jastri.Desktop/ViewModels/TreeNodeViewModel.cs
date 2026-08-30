using System.Globalization;
using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

public sealed class TreeNodeViewModel : ViewModelBase
{
    private const int PreviewLength = 24;

    private readonly Document _document;
    private string _preview = "";
    private bool _hasChildren;
    private bool _isExpanded;
    private bool _isSelected;
    private bool _hasError;
    private bool _isHidden;
    private bool _showEye;
    private bool _canDive;
    
    /// <summary>The JSON Pointer of the value this row shows.</summary>
    public string Pointer { get; }

    /// <summary>The key, or the index when the parent is an array.</summary>
    public string Key { get; }

    /// <summary>How many steps below the root this row sits.</summary>
    public int Depth { get; }
    
    /// <summary>True when the row names an object key, so the form can drop it.</summary>
    /// <remarks>An array row shares one item schema, so hiding it would hide every row.</remarks>
    public bool CanHide { get; }
    
    /// <summary>
    /// Creates one row and reads its value.
    /// </summary>
    /// <param name="document">The document the row reads.</param>
    /// <param name="pointer">The JSON Pointer of the value.</param>
    /// <param name="key">The key, or the index when the parent is an array.</param>
    /// <param name="depth">How many steps below the root the row sits.</param>
    /// <param name="canHide">True when the parent is an object.</param>
    public TreeNodeViewModel(Document document, string pointer, string key, int depth, bool canHide)
    {
        _document = document;
        Pointer = pointer;
        Key = key;
        Depth = depth;
        CanHide = canHide;
        Refresh();
    }
    
    /// <summary>A short description of the value.</summary>
    public string Preview
    {
        get => _preview;
        private set
        {
            if (_preview == value)
                return;
            _preview = value;
            RaisePropertyChanged();
        }
    }

    /// <summary>True when the value is an object or an array.</summary>
    public bool HasChildren
    {
        get => _hasChildren;
        private set
        {
            if (_hasChildren == value)
                return;
            _hasChildren = value;
            RaisePropertyChanged();
        }
    }

    /// <summary>True when the row is open, so its children are listed under it.</summary>
    public bool IsExpanded
    {
        get => _isExpanded;
        set
        {
            if (_isExpanded == value)
                return;
            _isExpanded = value;
            RaisePropertyChanged();
        }
    }

    /// <summary>True when this is the row the user last picked.</summary>
    public bool IsSelected
    {
        get => _isSelected;
        set
        {
            if (_isSelected == value)
                return;
            _isSelected = value;
            RaisePropertyChanged();
        }
    }
    
    /// <summary>
    /// True when the schema keeps this field out of the form.
    /// </summary>
    public bool IsHidden
    {
        get => _isHidden;
        private set
        {
            if (_isHidden == value)
                return;
            _isHidden = value;
            RaisePropertyChanged();
        }
    }

    /// <summary>True when a rule is broken at this pointer.</summary>
    public bool HasError
    {
        get => _hasError;
        set
        {
            if (_hasError == value)
                return;
            _hasError = value;
            RaisePropertyChanged();
        }
    }
    
    /// <summary>True when the row is one row of an object list, so it opens on a page of its own.</summary>
    /// <remarks>Nothing else has a page to dive to. A pick never dives.</remarks>
    public bool CanDive
    {
        get => _canDive;
        private set
        {
            if (_canDive == value)
                return;
            _canDive = value;
            RaisePropertyChanged();
        }
    }

    /// <summary>True when the row offers the hide toggle.</summary>
    public bool ShowEye
    {
        get => _showEye;
        set
        {
            if (_showEye == value)
                return;
            _showEye = value;
            RaisePropertyChanged();
        }
    }
    
    /// <summary>
    /// Re-reads the value from the document.
    /// </summary>
    /// <returns>True when the row gained or lost children, so the tree needs rebuilding.</returns>
    public bool Refresh()
    {
        JsonNode? value = JsonPointer.Resolve(_document.Root, Pointer);
        bool had = _hasChildren;

        HasChildren = value is JsonObject or JsonArray;
        Preview = Describe(value);
        IsHidden = CanHide && _document.FindSchema(Pointer)?.Hidden == true;
        CanDive = !CanHide && value is JsonObject;   // an array holds it, and it holds fields

        return HasChildren != had;
    }

    // ----------------HELPERS----------------

    // The tree shows what is in the file, so a value is described, never edited here.
    private static string Describe(JsonNode? value)
    {
        if (value is JsonArray list)
            return "[" + list.Count.ToString(CultureInfo.InvariantCulture) + "]";
        if (value is JsonObject group)
            return "{ " + group.Count.ToString(CultureInfo.InvariantCulture) + " }";
        if (value is not JsonValue leaf)
            return "null";
        if (leaf.TryGetValue(out string? text))
            return "\"" + Shorten(text) + "\"";

        return leaf.ToJsonString();
    }

    private static string Shorten(string text)
    {
        if (text.Length <= PreviewLength)
            return text;
        return text[..PreviewLength] + "...";
    }
}