using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels.Fields;

public sealed class BooleanFieldViewModel : FieldViewModel
{
    /// <summary>
    /// Creates a switch bound to one pointer.
    /// </summary>
    /// <param name="document">The document the field reads and writes.</param>
    /// <param name="schema">The rules for this field.</param>
    /// <param name="pointer">The JSON Pointer of the value.</param>
    public BooleanFieldViewModel(Document document, FieldSchema schema, string pointer)
        : base(document, schema, pointer)
    {
    }

    /// <summary>
    /// The state of the switch. Anything that is not true reads as off.
    /// </summary>
    public bool Value
    {
        get
        {
            JsonNode? node = JsonPointer.Resolve(Document.Root, Pointer);
            if (node is JsonValue value && value.TryGetValue(out bool flag))
                return flag;
            return false;
        }
        set
        {
            if (Value == value)
                return;
            Write(value);
        }
    }

    /// <inheritdoc/>
    public override void RefreshValue()
    {
        RaisePropertyChanged(nameof(Value));
    }
}