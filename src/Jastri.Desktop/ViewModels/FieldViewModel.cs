using System.Collections.Generic;
using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

/// <summary>Where a dragged field lands beside the field under the pointer.</summary>
public enum DropEdge
{
    /// <summary>No drop is over this field.</summary>
    None,
    /// <summary>The field lands in the slot above.</summary>
    Above,
    /// <summary>The field lands in the slot below.</summary>
    Below,
    /// <summary>The field lands inside this group, last.</summary>
    Into,
}

/// <summary>
/// One editable field in the form. Holds its pointer and reads the document through it.
/// </summary>
public abstract class FieldViewModel: ViewModelBase
{
    private string? _error;
    private bool _isDesignMode;
    private DropEdge _dropEdge;
    
    /// <summary>The document this field edits.</summary>
    protected Document Document { get; }

    /// <summary>The rules for this field.</summary>
    protected FieldSchema Schema { get; }

    /// <summary>The JSON Pointer of the value this field edits.</summary>
    public string Pointer { get; }
    
    /// <summary>True when the field sits in a list row, so the view hides its own label.</summary>
    public bool IsInline { get; internal set; }

    /// <summary>The caption shown above the input.</summary>
    public string Label => Schema.Label;

    /// <summary>The hint shown beside the caption, or null.</summary>
    public string? Description => Schema.Description;

    /// <summary>True when the schema lists this field as required.</summary>
    public bool IsRequired => Schema.Required;
    
    /// <summary>The fields nested inside this one. Empty for a field that holds a value.</summary>
    public virtual IReadOnlyList<FieldViewModel> Children => [];

    /// <summary>True when the shape tools are on, so the view shields the input and allows a drag.</summary>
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
            RaisePropertyChanged(nameof(ShowShield));
            foreach (FieldViewModel child in Children)
            {
                child.IsDesignMode = value;
            }
        }
    }

    /// <summary>True when the view covers this field with a shield.</summary>
    /// <remarks>A shield over a group would cover its children, so only a leaf gets one.</remarks>
    public bool ShowShield => _isDesignMode && Children.Count == 0;

    /// <summary>Where a drag in flight would drop, for the line the view draws.</summary>
    public DropEdge DropEdge
    {
        get => _dropEdge;
        internal set
        {
            if (_dropEdge == value)
                return;
            _dropEdge = value;
            RaisePropertyChanged();
            RaisePropertyChanged(nameof(IsDropAbove));
            RaisePropertyChanged(nameof(IsDropBelow));
            RaisePropertyChanged(nameof(IsDropInto));
        }
    }

    /// <summary>True when a drop would land above this field.</summary>
    public bool IsDropAbove => _dropEdge == DropEdge.Above;

    /// <summary>True when a drop would land below this field.</summary>
    public bool IsDropBelow => _dropEdge == DropEdge.Below;

    /// <summary>True when a drop would land inside this group.</summary>
    public bool IsDropInto => _dropEdge == DropEdge.Into;
    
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