using System;
using System.Collections.Generic;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels.Fields;

/// <summary>
/// Builds the field view model that matches one schema node.
/// </summary>
internal static class FieldFactory
{
    /// <summary>
    /// Creates the field for one schema node, or null when no widget covers its kind.
    /// </summary>
    /// <param name="document">The document the field reads and writes.</param>
    /// <param name="schema">The rules for the field.</param>
    /// <param name="pointer">The JSON Pointer of the value.</param>
    /// <param name="openFolds">The pointers of the containers the user left open.</param>
    /// <param name="depth">How many object list rows on this page hold the field.</param>
    public static FieldViewModel? Create(Document document, FieldSchema schema, string pointer, ISet<string> openFolds, int depth = 0)
    {
        switch (schema.Kind)
        {
            case FieldKind.String:
                if (schema.EnumValues.Count > 0)
                    return new ChoiceFieldViewModel(document, schema, pointer);
                if (schema.Format is "date-time" or "date" or "time")
                    return new DateTimeFieldViewModel(document, schema, pointer);
                if (schema.Widget is "colour" or "color" || schema.Format is "colour" or "color")
                    return new ColourFieldViewModel(document, schema, pointer);
                if (schema.Widget is "path")
                    return new PathFieldViewModel(document, schema, pointer);
                return new StringFieldViewModel(document, schema, pointer);
            case FieldKind.Integer:
            case FieldKind.Number:
                return new NumberFieldViewModel(document, schema, pointer);
            case FieldKind.Boolean:
                return new BooleanFieldViewModel(document, schema, pointer);
            case FieldKind.Object:
                return new GroupFieldViewModel(document, schema, pointer, openFolds, depth);
            case FieldKind.Array:
                return new ListFieldViewModel(document, schema, pointer, openFolds, depth);
            default:
                throw new InvalidOperationException($"Unknown field kind: {schema.Kind}");
        }
    }
}