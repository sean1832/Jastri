using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

public sealed class StringFieldViewModel: FieldViewModel
{
    /// <summary>
    /// Creates a text field bound to one pointer.
    /// </summary>
    /// <param name="document">The document the field reads and writes.</param>
    /// <param name="schema">The rules for this field.</param>
    /// <param name="pointer">The JSON Pointer of the value.</param>
    public StringFieldViewModel(Document document, FieldSchema schema, string pointer)
        : base(document, schema, pointer)
    {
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
            Document.Set(Pointer, value);
        }
    }
    
    /// <inheritdoc/>
    public override void RefreshValue()
    {
        RaisePropertyChanged(nameof(Value));
    }
}