using System.Collections.Generic;
using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels.Fields;

/// <summary>
/// One editable field in the form. Holds its pointer and reads the document through it.
/// </summary>
public abstract class FieldViewModel: ViewModelBase
{
    private string? _error;
    private bool _isDesignMode;
    private bool _isDropTarget;
    private bool _isDragging;
    private bool _isOpen;

    /// <summary>The document this field edits.</summary>
    protected Document Document { get; }

    /// <summary>The rules for this field.</summary>
    protected FieldSchema Schema { get; set; }

    /// <summary>The JSON Pointer of the value this field edits.</summary>
    public string Pointer { get; }
    
    /// <summary>True when the field sits in a list row, so the view hides its own label.</summary>
    public bool IsInline { get; internal set; }

    /// <summary>True when the field is one row of a list, so the bar above it carries its name.</summary>
    public bool IsRow { get; internal set; }

    /// <summary>True when the field holds other fields, so its row folds open instead of showing an editor.</summary>
    /// <remarks>Read from the kind, so an object row and a list row fold the same way.</remarks>
    public bool IsContainer => Schema.Kind is FieldKind.Object or FieldKind.Array;

    // The kind of value the field was built for. A loose list rebuilds a row whose kind changed.
    internal FieldKind Kind => Schema.Kind;

    /// <summary>The name this row shows in a list bar. Empty when nothing names it.</summary>
    public virtual string RowName => "";

    /// <summary>True when the list holding this row folds its fields open under the bar.</summary>
    /// <remarks>Written by the list, because one row is open at a time.</remarks>
    public bool IsOpen
    {
        get => _isOpen;
        internal set
        {
            if (_isOpen == value)
                return;
            _isOpen = value;
            RaisePropertyChanged();
        }
    }

    /// <summary>Re-reads the name of this row. Called when a value inside it changes.</summary>
    internal void RefreshRowName()
    {
        RaisePropertyChanged(nameof(RowName));
    }

    /// <summary>The caption shown above the input.</summary>
    public string Label => Schema.Label;

    /// <summary>The hint shown beside the caption, or null.</summary>
    public string? Description => Schema.Description;

    /// <summary>True when the schema lists this field as required.</summary>
    public bool IsRequired => Schema.Required;

    /// <summary>True when this field could name each row of the list it sits in.</summary>
    /// <remarks>
    /// Only a text field held by an object row of a list, and only a plain one. The rule sits on
    /// the list, so no shape shared between the rows is asked for and rows free to differ keep it.
    /// </remarks>
    public bool CanNameRow
    {
        get
        {
            if (Schema.Kind != FieldKind.String || Schema.IsSeparator || Schema.TagValue is not null)
                return false;
            if (JsonPointer.Resolve(Document.Root, JsonPointer.Parent(Pointer)) is not JsonObject)
                return false;
            return JsonPointer.Resolve(Document.Root, ListPointer) is JsonArray;
        }
    }

    /// <summary>True when this field names each row of the list it sits in.</summary>
    /// <remarks>The list answers first. A shape carrying its own keyword answers for its rows.</remarks>
    public bool IsRowName
    {
        get
        {
            string key = JsonPointer.LastSegment(Pointer);
            if (Document.FindSchema(ListPointer)?.RowLabelKey is { } named)
                return named == key;
            return Document.FindSchema(JsonPointer.Parent(Pointer))?.RowLabelKey == key;
        }
    }

    // The list this field would shape the rows of, empty when no list is two steps above it.
    private string ListPointer => JsonPointer.Parent(JsonPointer.Parent(Pointer));
    
    /// <summary>The fields nested inside this one. Empty for a field that holds a value.</summary>
    public virtual IReadOnlyList<FieldViewModel> Children => [];

    /// <summary>True when the shape tools are on, so the view frames the field and allows a drag.</summary>
    /// <remarks>Pushed down by the form, because a DataTemplate cannot reach the shell.</remarks>
    public bool IsDesignMode
    {
        get => _isDesignMode;
        internal set
        {
            if (_isDesignMode == value)
                return;
            _isDesignMode = value;
            RaisePropertyChanged();
            RaisePropertyChanged(nameof(IsDesignLeaf));
            RaisePropertyChanged(nameof(CanEditKey));
            OnDesignModeChanged();
            foreach (FieldViewModel child in Children)
            {
                child.IsDesignMode = value;
            }
        }
    }

    /// <summary>Called when the mode changes, for a field the mode redraws.</summary>
    protected virtual void OnDesignModeChanged()
    {
    }

    /// <summary>True when the key of this field may be renamed, removed or moved where it stands.</summary>
    /// <remarks>
    /// Read rather than pushed, so a field is right the moment it is made and no rebuild has to
    /// remember to set it. A key belongs to an object, and the schema is what drew the form, so
    /// the schema of the container answers. A list holds rows, and a row index is not a key.
    /// </remarks>
    public bool CanEditKey => AllowsKeyEdit(Document, _isDesignMode) && IsObjectAt(Document, JsonPointer.Parent(Pointer));

    /// <summary>True when key edits are taken in the mode on screen.</summary>
    /// <param name="document">The document the edit lands on.</param>
    /// <param name="isDesignMode">True when the shape tools are on.</param>
    /// <remarks>
    /// The one place this is decided. On a document that carries a shape, a key edit writes the
    /// schema, which is design work. On one that does not, a key is data, the same as a list row,
    /// so both modes take it and no control is a dead end until a mode switch.
    /// </remarks>
    internal static bool AllowsKeyEdit(Document document, bool isDesignMode)
    {
        return isDesignMode || !document.IsShapeCarried;
    }

    /// <summary>True when the value at one pointer is an object, so the form draws keys for it.</summary>
    /// <param name="document">The document to read.</param>
    /// <param name="pointer">The JSON Pointer of the value.</param>
    /// <remarks>
    /// The one place this is decided. The schema drew the form, so it answers first. Where it
    /// says nothing the shape is read from the data, which is what an inferred schema reads too.
    /// </remarks>
    internal static bool IsObjectAt(Document document, string pointer)
    {
        FieldSchema? schema = document.FindSchema(pointer);
        if (schema is not null)
            return schema.Kind == FieldKind.Object;
        return JsonPointer.Resolve(document.Root, pointer) is JsonObject;
    }

    /// <summary>True when the field contains other fields, so the view leaves its inside reachable.</summary>
    /// <remarks>Asked of the type, not of the children, or an empty group would seal itself shut.</remarks>
    protected virtual bool HostsFields => false;

    /// <summary>True when the shape tools are on and the field holds a value of its own.</summary>
    /// <remarks>The view shields and dims one of these, so an input never eats a drag.</remarks>
    public bool IsDesignLeaf => _isDesignMode && !HostsFields;

    /// <summary>True when a drag in flight would land inside this group.</summary>
    public bool IsDropTarget
    {
        get => _isDropTarget;
        internal set
        {
            if (_isDropTarget == value)
                return;
            _isDropTarget = value;
            RaisePropertyChanged();
        }
    }
    
    /// <summary>True when a drag in flight is carrying this field.</summary>
    public bool IsDragging
    {
        get => _isDragging;
        internal set
        {
            if (_isDragging == value)
                return;
            _isDragging = value;
            RaisePropertyChanged();
        }
    }
    
    /// <summary>
    /// Creates a field bound to one pointer in one document.
    /// </summary>
    /// <param name="document">The document the field reads and writes.</param>
    /// <param name="schema">The rules for this field.</param>
    /// <param name="pointer">The JSON Pointer of the value.</param>
    protected FieldViewModel(Document document, FieldSchema schema, string pointer)
    {
        Document = document;
        Schema = schema;
        Pointer = pointer;
    }

    /// <summary>Re-reads the caption and the hint from the schema.</summary>
    /// <remarks>A caption is not a shape, so the field repaints rather than the form rebuilding.</remarks>
    public void RefreshCaption()
    {
        FieldSchema? schema = Document.FindSchema(Pointer);
        if (schema is not null)
            Schema = schema;
        RaisePropertyChanged(nameof(Label));
        RaisePropertyChanged(nameof(Description));
    }
    
    /// <summary>
    /// Writes the value at this field's pointer, adding the key when the data does not have it yet.
    /// </summary>
    /// <param name="value">The value to store.</param>
    /// <param name="step">Whether the edit starts a new undo step or joins the newest one.</param>
    protected void Write(JsonNode? value, UndoStep step = UndoStep.New)
    {
        if (JsonPointer.TryResolve(Document.Root, Pointer, out _))
        {
            Document.Set(Pointer, value, step: step);
            return;
        }
        Document.Insert(Pointer, value);
    }
    
    /// <summary>
    /// True when the field has a validation message.
    /// </summary>
    public bool HasError => _error is not null;
    
    /// <summary>
    /// The current validation message, or null when the value is good.
    /// </summary>
    public string? Error
    {
        get => _error;
        private set
        {
            if (_error == value)
                return;
            _error = value;
            RaisePropertyChanged();
            RaisePropertyChanged(nameof(HasError));
        }
    }
    
    /// <summary>
    /// Re-reads the value from the document. Called when Changed names this pointer.
    /// </summary>
    public abstract void RefreshValue();

    /// <summary>
    /// Re-runs the rules for this one field.
    /// </summary>
    public virtual void RefreshError()
    {
        IReadOnlyList<ValidationError> errors = Document.Validate(Pointer);
        if (errors.Count == 0)
        {
            Error = null;
            return;
        }
        Error = errors[0].Message;
    }
}