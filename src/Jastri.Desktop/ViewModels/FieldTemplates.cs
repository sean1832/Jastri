using System;
using System.Collections.Generic;

namespace Jastri.Desktop.ViewModels;

/// <summary>The shape one palette button writes.</summary>
/// <param name="SchemaJson">The schema node for the new field.</param>
/// <param name="DataJson">The data value for the new field, or null when the field holds none.</param>
internal readonly record struct FieldTemplate(string SchemaJson, string? DataJson);

/// <summary>
/// The palette. A name labels the button and is also the key stem a new field takes.
/// </summary>
/// <remarks>Schema text, not a CLR object, so nothing here needs reflection.</remarks>
internal static class FieldTemplates
{
    private static readonly Dictionary<string, FieldTemplate> Entries = new(StringComparer.Ordinal)
    {
        ["text"] = new FieldTemplate("""{ "type": "string" }""", """ "" """),
        ["longText"] = new FieldTemplate("""{ "type": "string", "x-widget": "text" }""", """ "" """),
        ["number"] = new FieldTemplate("""{ "type": "number" }""", "0"),
        ["toggle"] = new FieldTemplate("""{ "type": "boolean" }""", "false"),
        ["options"] = new FieldTemplate("""{ "type": "string", "enum": [ "One", "Two" ] }""", """ "One" """),
        ["date"] = new FieldTemplate("""{ "type": "string", "format": "date-time" }""", """ "" """),
        ["colour"] = new FieldTemplate("""{ "type": "string", "x-widget": "colour" }""", """ "#4d9fff" """),
        ["path"] = new FieldTemplate("""{ "type": "string", "x-widget": "path" }""", """ "" """),
        ["group"] = new FieldTemplate("""{ "type": "object", "properties": { } }""", "{ }"),
        // no items, so the kind is picked per row. A list pinned to text on the way in reads as
        // broken next to a loose list from a file, and nothing on screen tells them apart.
        ["list"] = new FieldTemplate("""{ "type": "array" }""", "[ ]"),
        ["blockList"] = new FieldTemplate("""{ "type": "array", "items": { "type": "object", "properties": { } } }""", "[ ]"),
    };

    /// <summary>
    /// Finds the shape one palette button writes.
    /// </summary>
    /// <param name="name">The palette entry.</param>
    /// <param name="template">The shape that entry writes.</param>
    /// <returns>True when the palette holds that entry.</returns>
    public static bool TryGet(string name, out FieldTemplate template)
    {
        return Entries.TryGetValue(name, out template);
    }
}
