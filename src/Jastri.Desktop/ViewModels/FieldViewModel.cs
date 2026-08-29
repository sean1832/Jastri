using System.Collections.Generic;
using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

/// <summary>
/// One editable field in the form. Holds its pointer and reads the document through it.
/// </summary>
public abstract class FieldViewModel: ViewModelBase
{
    private string? _error;
    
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