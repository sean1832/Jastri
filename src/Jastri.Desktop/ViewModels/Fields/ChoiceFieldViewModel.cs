using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels.Fields;

public sealed class ChoiceFieldViewModel : FieldViewModel
{
    /// <summary>
    /// Creates a dropdown bound to one pointer.
    /// </summary>
    /// <param name="document">The document the field reads and writes.</param>
    /// <param name="schema">The rules for this field.</param>
    /// <param name="pointer">The JSON Pointer of the value.</param>
    public ChoiceFieldViewModel(Document document, FieldSchema schema, string pointer)
        : base(document, schema, pointer)
    {
    }
    
    /// <summary>The values the schema allows, in schema order.</summary>
    public IReadOnlyList<string> Options => Schema.EnumValues;

    /// <summary>
    /// The chosen value, or null when the data holds something the list does not have.
    /// </summary>
    public string? Value
    {
        get
        {
            JsonNode? node = JsonPointer.Resolve(Document.Root, Pointer);
            if (node is not JsonValue value || !value.TryGetValue(out string? text))
                return null;
            if (!Schema.EnumValues.Contains(text, StringComparer.Ordinal))
                return null;
            return text;
        }
        set
        {
            if (value is null || Value == value)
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