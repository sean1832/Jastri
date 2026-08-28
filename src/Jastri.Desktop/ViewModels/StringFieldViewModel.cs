using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

public sealed class StringFieldViewModel: FieldViewModel
{
    /// <summary>
    /// A string longer than this does not fit one line at the form width.
    /// </summary>
    private const int MultilineLengthThreshold = 90;

    private bool _isMultiline;
    private bool _continueUndoStep;
    
    /// <summary>
    /// Creates a text field bound to one pointer.
    /// </summary>
    /// <param name="document">The document the field reads and writes.</param>
    /// <param name="schema">The rules for this field.</param>
    /// <param name="pointer">The JSON Pointer of the value.</param>
    public StringFieldViewModel(Document document, FieldSchema schema, string pointer)
        : base(document, schema, pointer)
    {
        _isMultiline = ShouldStartMultiline();
    }
    
    /// <summary>
    /// True when the box takes line breaks and grows tall. The user may change it.
    /// </summary>
    public bool IsMultiline
    {
        get => _isMultiline;
        set
        {
            if (_isMultiline == value)
                return;
            _isMultiline = value;
            RaisePropertyChanged();
        }
    }
    
    /// <summary>
    /// The text in the box. Reading hits the document, so there is no cached copy.
    /// </summary>
    public string Value
    {
        get
        {
            JsonNode? node = JsonPointer.Resolve(Document.Root, Pointer);
            if (node is JsonValue value && value.TryGetValue(out string? text))
                return text;
            return node?.ToString() ?? "";
        }
        set
        {
            if (Value == value)
                return;

            UndoStep step = UndoStep.New;
            if (_continueUndoStep)
                step = UndoStep.Same;
            Document.Set(Pointer, value, step: step);

            // a trailing space ends the word, so the next keystroke starts a new step
            _continueUndoStep = value.Length > 0 && !char.IsWhiteSpace(value[^1]);
        }
    }
    
    /// <inheritdoc/>
    public override void RefreshValue()
    {
        RaisePropertyChanged(nameof(Value));
    }

    private bool ShouldStartMultiline()
    {
        if (Schema.Widget is not null)
            return Schema.Widget == "textarea";
        if (Schema.MaxLength is { } maxLength)
            return maxLength > MultilineLengthThreshold;

        string text = Value;
        if (text.Contains('\n'))
            return true; // contains a linebreak, we know for sure it should be multiline
        return text.Length > MultilineLengthThreshold; // if text longer than threshold
    }
}