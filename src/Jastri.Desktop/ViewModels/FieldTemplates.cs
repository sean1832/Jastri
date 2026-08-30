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
        ["text"] = new("""{ "type": "string" }""", """ "" """),
        ["longText"] = new("""{ "type": "string", "x-widget": "text" }""", """ "" """),
        ["number"] = new("""{ "type": "number" }""", "0"),
        ["toggle"] = new("""{ "type": "boolean" }""", "false"),
        ["options"] = new("""{ "type": "string", "enum": [ "One", "Two" ] }""", """ "One" """),
        ["date"] = new("""{ "type": "string", "format": "date-time" }""", """ "" """),
        ["colour"] = new("""{ "type": "string", "x-widget": "colour" }""", """ "#4d9fff" """),
        ["image"] = new("""{ "type": "string", "x-widget": "image" }""", """ "" """),
        ["file"] = new("""{ "type": "string", "x-widget": "file" }""", """ "" """),
        ["group"] = new("""{ "type": "object", "properties": { } }""", "{ }"),
        ["list"] = new("""{ "type": "array", "items": { "type": "string" } }""", "[ ]"),
        ["blockList"] = new("""{ "type": "array", "items": { "type": "object", "properties": { } } }""", "[ ]"),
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
