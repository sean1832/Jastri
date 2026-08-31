using System;
using System.Collections.Generic;
using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

/// <summary>What a field move did.</summary>
/// <param name="Moved">True when the document changed.</param>
/// <param name="Refusal">Why the move was refused, or null when nothing needs saying.</param>
/// <param name="Pointer">Where the field landed, empty when it kept its place.</param>
internal readonly record struct MoveResult(bool Moved, string? Refusal, string Pointer)
{
    /// <summary>The move did not happen, and nothing needs saying.</summary>
    public static MoveResult Refused => new(false, null, "");
}

/// <summary>
/// The shape edits a palette or a drag makes: add, remove, rename, and move a field.
/// </summary>
/// <remarks>
/// Holds no view state. The caller owns the mode rule, the picked field, and the status bar.
/// </remarks>
internal sealed class FieldDesigner
{
    private readonly Document _document;
    private readonly SchemaEditor _editor;

    // Named once, because the drag shows it before the drop and Move shows it after.
    private const string RowBoundaryMessage =
        "A field cannot cross a block list boundary. Every row shares one template.";

    /// <summary>
    /// Binds the designer to one document.
    /// </summary>
    /// <param name="document">The document to edit.</param>
    /// <param name="editor">The key edits the designer builds on.</param>
    public FieldDesigner(Document document, SchemaEditor editor)
    {
        _document = document;
        _editor = editor;
    }

    /// <summary>
    /// Adds a field to an object.
    /// </summary>
    /// <param name="templateName">The palette entry to add.</param>
    /// <param name="container">The JSON Pointer of the object in the data it joins.</param>
    /// <param name="targetKey">The key it lands beside, or null to leave it last.</param>
    /// <param name="edge">Which slot it takes.</param>
    /// <returns>True when the field was added.</returns>
    /// <remarks>One compound edit, so one undo takes back both the schema and the data.</remarks>
    public bool Add(string templateName, string container, string? targetKey, DropEdge edge)
    {
        if (!FieldTemplates.TryGet(templateName, out FieldTemplate template))
            return false;
        if (!_editor.TryContainerSchemaPointer(container, out string containerSchemaPointer))
            return false;

        string key = _editor.FreeKey(container, templateName);
        string propertiesPointer = containerSchemaPointer + "/properties";
        List<string> rows = _editor.Containers(container);

        using BatchScope batch = _document.BeginBatch();
        // a block list with no rows gets one, so the new field has a row to show in
        if (rows.Count == 0)
        {
            string listPointer = JsonPointer.Parent(container);
            if (JsonPointer.TryResolve(_document.Root, listPointer, out JsonNode? listNode) && listNode is JsonArray { Count: 0 })
            {
                _document.Insert(JsonPointer.Child(listPointer, "-"), new JsonObject());
                rows = _editor.Containers(container);
            }
        }

        if (!JsonPointer.TryResolve(_document.SchemaRoot, propertiesPointer, out _))
            _document.Insert(propertiesPointer, new JsonObject(), EditTarget.Schema);
        _document.Insert(JsonPointer.Child(propertiesPointer, key), JsonNode.Parse(template.SchemaJson), EditTarget.Schema);

        if (template.DataJson is not null)
        {
            foreach (string row in rows)
            {
                _document.Insert(JsonPointer.Child(row, key), JsonNode.Parse(template.DataJson));
            }
        }

        if (targetKey is null)
            return true;

        _editor.SlotKey(propertiesPointer, key, targetKey, edge, EditTarget.Schema);
        foreach (string row in rows)
        {
            _editor.SlotKey(row, key, targetKey, edge, EditTarget.Data);
        }
        return true;
    }

    /// <summary>
    /// Adds a field at the slot a palette drag landed on.
    /// </summary>
    /// <param name="templateName">The palette entry to add.</param>
    /// <param name="toPointer">The JSON Pointer of the field it lands beside, or the group it lands in.</param>
    /// <param name="edge">Which slot it takes.</param>
    /// <returns>True when the field was added.</returns>
    public bool AddAt(string templateName, string toPointer, DropEdge edge)
    {
        if (edge == DropEdge.None)
            return false;
        if (edge == DropEdge.Into)
            return Add(templateName, SlotContainer(toPointer, edge), null, edge);
        return Add(templateName, SlotContainer(toPointer, edge), JsonPointer.LastSegment(toPointer), edge);
    }

    /// <summary>
    /// Names why a new field cannot land on this slot, or null when it can.
    /// </summary>
    /// <param name="toPointer">The JSON Pointer of the field it would land beside, or the group it would land in.</param>
    /// <param name="edge">Which slot it would take.</param>
    /// <remarks>Reads the shape only, so a palette drag can name the reason before the drop.</remarks>
    public string? AddRefusal(string toPointer, DropEdge edge)
    {
        if (edge == DropEdge.None)
            return null;
        if (!_editor.TryContainerSchemaPointer(SlotContainer(toPointer, edge), out _))
            return "A new field needs an object to land in.";
        return null;
    }

    /// <summary>
    /// Takes one field out of the schema and out of the file.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the field in the data.</param>
    /// <param name="schemaPointer">The JSON Pointer of the field in the schema.</param>
    /// <param name="key">The key of the field.</param>
    public void Remove(string pointer, string schemaPointer, string key)
    {
        using BatchScope batch = _document.BeginBatch();
        _editor.DropRowLabel(JsonPointer.Parent(JsonPointer.Parent(schemaPointer)), key);
        _document.Remove(schemaPointer, EditTarget.Schema);
        foreach (string container in _editor.Containers(JsonPointer.Parent(pointer)))
        {
            string dataPointer = JsonPointer.Child(container, key);
            if (JsonPointer.TryResolve(_document.Root, dataPointer, out _))
                _document.Remove(dataPointer);
        }
    }

    /// <summary>
    /// Adds one key holding a blank value to an object, leaving the schema alone.
    /// </summary>
    /// <param name="container">The JSON Pointer of the object in the data.</param>
    /// <param name="templateName">The palette entry the new key holds.</param>
    /// <param name="targetKey">The key it lands beside, or null to leave it last.</param>
    /// <param name="edge">Which slot it takes.</param>
    /// <returns>True when the key was added.</returns>
    /// <remarks>
    /// For a schema read from the data, which names the keys the data holds and so follows on
    /// its own. The palette entry supplies only the value, because a widget is a shape decision.
    /// </remarks>
    public bool AddKeyInData(string container, string templateName, string? targetKey, DropEdge edge)
    {
        if (!FieldTemplates.TryGet(templateName, out FieldTemplate template) || template.DataJson is null)
            return false;

        List<string> places = _editor.Containers(container);
        if (places.Count == 0)
            return false;

        string key = _editor.FreeKey(container, templateName);
        using BatchScope batch = _document.BeginBatch();
        foreach (string place in places)
        {
            if (JsonPointer.Resolve(_document.Root, place) is JsonObject)
                _document.Insert(JsonPointer.Child(place, key), JsonNode.Parse(template.DataJson));
        }

        if (targetKey is null)
            return true;

        // the key joins at the end, so a drop beside a field then walks it to that slot
        foreach (string place in places)
        {
            _editor.SlotKey(place, key, targetKey, edge, EditTarget.Data);
        }
        return true;
    }

    /// <summary>
    /// Takes one field out of the file, leaving the schema alone.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the field in the data.</param>
    /// <remarks>
    /// For a schema read from the data. Writing the schema too would make the file carry one,
    /// and the next open would then treat those keys as a contract.
    /// </remarks>
    public void RemoveInData(string pointer)
    {
        string key = JsonPointer.LastSegment(pointer);
        using BatchScope batch = _document.BeginBatch();
        foreach (string container in _editor.Containers(JsonPointer.Parent(pointer)))
        {
            string dataPointer = JsonPointer.Child(container, key);
            if (JsonPointer.TryResolve(_document.Root, dataPointer, out _))
                _document.Remove(dataPointer);
        }
    }

    /// <summary>
    /// Gives one field a new key in the file, leaving the schema alone.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the field in the data.</param>
    /// <param name="oldKey">The key as it reads now.</param>
    /// <param name="newKey">The key it takes.</param>
    /// <returns>The JSON Pointer the field now has, or null when the rename was refused.</returns>
    /// <remarks>For a schema read from the data, which names the keys the data already holds.</remarks>
    public string? RenameInData(string pointer, string oldKey, string newKey)
    {
        if (newKey.Length == 0 || newKey == oldKey)
            return null;

        string containerPointer = JsonPointer.Parent(pointer);
        List<string> containers = _editor.Containers(containerPointer);
        foreach (string container in containers)
        {
            if (JsonPointer.TryResolve(_document.Root, JsonPointer.Child(container, newKey), out _))
                return null;
        }

        using (_document.BeginBatch())
        {
            foreach (string container in containers)
            {
                _editor.RenameKey(container, oldKey, newKey, EditTarget.Data);
            }
        }
        return JsonPointer.Child(containerPointer, newKey);
    }

    /// <summary>
    /// Gives one field a new key.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the field in the data.</param>
    /// <param name="schemaPointer">The JSON Pointer of the field in the schema.</param>
    /// <param name="oldKey">The key as it reads now.</param>
    /// <param name="newKey">The key it takes.</param>
    /// <returns>The JSON Pointer the field now has, or null when the rename was refused.</returns>
    /// <remarks>
    /// One compound edit on the schema and the data. A key already in use refuses the rename.
    /// </remarks>
    public string? Rename(string pointer, string schemaPointer, string oldKey, string newKey)
    {
        if (newKey.Length == 0 || newKey == oldKey)
            return null;

        string propertiesPointer = JsonPointer.Parent(schemaPointer);
        if (!JsonPointer.TryResolve(_document.SchemaRoot, propertiesPointer, out JsonNode? node))
            return null;
        if (node is not JsonObject properties || properties.ContainsKey(newKey))
            return null;

        string containerPointer = JsonPointer.Parent(pointer);
        List<string> containers = _editor.Containers(containerPointer);
        foreach (string container in containers)
        {
            if (JsonPointer.TryResolve(_document.Root, JsonPointer.Child(container, newKey), out _))
                return null;
        }

        using (_document.BeginBatch())
        {
            _editor.RenameKey(propertiesPointer, oldKey, newKey, EditTarget.Schema);
            _editor.RenameRequired(JsonPointer.Parent(propertiesPointer), oldKey, newKey);
            _editor.RenameRowLabel(JsonPointer.Parent(propertiesPointer), oldKey, newKey);
            foreach (string container in containers)
            {
                _editor.RenameKey(container, oldKey, newKey, EditTarget.Data);
            }
        }
        return JsonPointer.Child(containerPointer, newKey);
    }

    /// <summary>
    /// Moves one field a place up or down among its siblings.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the field in the data.</param>
    /// <param name="schemaPointer">The JSON Pointer of the field in the schema.</param>
    /// <param name="key">The key of the field.</param>
    /// <param name="offset">How many places to shift, negative for up.</param>
    /// <returns>True when the field moved.</returns>
    /// <remarks>
    /// Field order is key order in properties, so a reorder is a Move on the schema keys.
    /// The data keys follow, so the saved file reads in the order the form shows.
    /// </remarks>
    public bool Nudge(string pointer, string schemaPointer, string key, int offset)
    {
        string propertiesPointer = JsonPointer.Parent(schemaPointer);
        if (!JsonPointer.TryResolve(_document.SchemaRoot, propertiesPointer, out JsonNode? node))
            return false;
        if (node is not JsonObject properties)
            return false;

        List<string> keys = [];
        foreach (KeyValuePair<string, JsonNode?> property in properties)
        {
            keys.Add(property.Key);
        }

        int from = keys.IndexOf(key);
        int to = from + offset;
        if (from < 0 || to < 0 || to >= keys.Count)
            return false;

        using BatchScope batch = _document.BeginBatch();
        _document.Move(
            JsonPointer.Child(propertiesPointer, keys[from]),
            JsonPointer.Child(propertiesPointer, keys[to]),
            EditTarget.Schema);

        foreach (string container in _editor.Containers(JsonPointer.Parent(pointer)))
        {
            string dataFrom = JsonPointer.Child(container, keys[from]);
            string dataTo = JsonPointer.Child(container, keys[to]);
            if (JsonPointer.TryResolve(_document.Root, dataFrom, out _)
                && JsonPointer.TryResolve(_document.Root, dataTo, out _))
            {
                _document.Move(dataFrom, dataTo);
            }
        }
        return true;
    }

    /// <summary>
    /// Moves one field a place up or down among its siblings, leaving the schema alone.
    /// </summary>
    /// <param name="pointer">The JSON Pointer of the field in the data.</param>
    /// <param name="offset">How many places to shift, negative for up.</param>
    /// <returns>True when the field moved.</returns>
    /// <remarks>
    /// For an object the schema does not shape, or a schema read from the data. Either way the
    /// order lives in the data key order, so the move lands there.
    /// </remarks>
    public bool NudgeInData(string pointer, int offset)
    {
        string containerPointer = JsonPointer.Parent(pointer);
        if (!JsonPointer.TryResolve(_document.Root, containerPointer, out JsonNode? node))
            return false;
        if (node is not JsonObject container)
            return false;

        List<string> keys = [];
        foreach (KeyValuePair<string, JsonNode?> property in container)
        {
            keys.Add(property.Key);
        }

        int from = keys.IndexOf(JsonPointer.LastSegment(pointer));
        int to = from + offset;
        if (from < 0 || to < 0 || to >= keys.Count)
            return false;

        _document.Move(
            JsonPointer.Child(containerPointer, keys[from]),
            JsonPointer.Child(containerPointer, keys[to]));
        return true;
    }

    /// <summary>
    /// Names why a drop would be refused, or null when it would go through.
    /// </summary>
    /// <param name="fromPointer">The JSON Pointer of the field being dragged.</param>
    /// <param name="toPointer">The JSON Pointer of the field it lands beside, or the group it lands in.</param>
    /// <param name="edge">Which slot it would take.</param>
    /// <remarks>Reads the shape only, so a drag can name the reason before the drop.</remarks>
    public string? DropRefusal(string fromPointer, string toPointer, DropEdge edge)
    {
        if (edge == DropEdge.None || fromPointer.Length == 0)
            return null;

        string fromContainer = JsonPointer.Parent(fromPointer);
        string toContainer = edge == DropEdge.Into ? toPointer : JsonPointer.Parent(toPointer);
        if (fromContainer == toContainer)
            return null;
        if (!string.Equals(_editor.RowPrefix(fromContainer), _editor.RowPrefix(toContainer), StringComparison.Ordinal))
            return RowBoundaryMessage;
        return null;
    }

    /// <summary>
    /// Moves a field to the slot beside another field, or into a group.
    /// </summary>
    /// <param name="fromPointer">The JSON Pointer of the field being dragged.</param>
    /// <param name="toPointer">The JSON Pointer of the field it lands beside, or the group it lands in.</param>
    /// <param name="edge">Which slot it takes.</param>
    /// <remarks>
    /// One compound edit on the schema and the data. A key already in the destination refuses
    /// the drop, and so does a drop that crosses a block list boundary.
    /// </remarks>
    public MoveResult Move(string fromPointer, string toPointer, DropEdge edge)
    {
        if (edge == DropEdge.None || fromPointer.Length == 0 || fromPointer == toPointer)
            return MoveResult.Refused;

        string key = JsonPointer.LastSegment(fromPointer);
        string fromContainer = JsonPointer.Parent(fromPointer);
        string toContainer = edge == DropEdge.Into ? toPointer : JsonPointer.Parent(toPointer);

        // A group cannot land inside itself.
        if (toContainer == fromPointer || toContainer.StartsWith(fromPointer + "/", StringComparison.Ordinal))
            return MoveResult.Refused;
        if (!_editor.TrySchemaPointer(fromPointer, out string fromSchemaPointer))
            return MoveResult.Refused;
        if (!_editor.TryContainerSchemaPointer(toContainer, out string toObjectSchemaPointer))
            return MoveResult.Refused;

        string fromProperties = JsonPointer.Parent(fromSchemaPointer);

        // A field that stays in its own object keeps its pointer, so nothing needs reselecting.
        if (fromContainer == toContainer)
        {
            bool reordered = _editor.ReorderField(
                fromProperties, fromContainer, key, JsonPointer.LastSegment(toPointer), edge);
            return new MoveResult(reordered, null, "");
        }

        // The rows must line up, or the drop is a migration rather than a move.
        if (!string.Equals(_editor.RowPrefix(fromContainer), _editor.RowPrefix(toContainer), StringComparison.Ordinal))
            return new MoveResult(false, RowBoundaryMessage, "");

        List<string> fromContainers = _editor.Containers(fromContainer);
        List<string> toContainers = _editor.Containers(toContainer);
        if (fromContainers.Count != toContainers.Count)
            return MoveResult.Refused;
        if (!_editor.IsKeyFree(toObjectSchemaPointer + "/properties", toContainers, key))
            return new MoveResult(false, "That key is already in the group you dropped on.", "");

        MoveAcross(fromProperties, toObjectSchemaPointer, fromContainers, toContainers, key, toPointer, edge);
        return new MoveResult(true, null, JsonPointer.Child(toContainer, key));
    }

    // Where a palette drop lands. Into a group it is the group, beside a field it is the
    // object that field sits in.
    private string SlotContainer(string toPointer, DropEdge edge)
    {
        if (edge == DropEdge.Into)
            return _editor.IntoContainer(toPointer);
        return JsonPointer.Parent(toPointer);
    }

    // The write half of a move between objects. The schema key and every row move together,
    // then the key takes its slot beside the field the drop landed on.
    private void MoveAcross(
        string fromProperties,
        string toObjectSchemaPointer,
        List<string> fromContainers,
        List<string> toContainers,
        string key,
        string toPointer,
        DropEdge edge)
    {
        string toProperties = toObjectSchemaPointer + "/properties";

        using BatchScope batch = _document.BeginBatch();
        // the field leaves the row template, so the rule that named it goes with it
        _editor.DropRowLabel(JsonPointer.Parent(fromProperties), key);
        _editor.MoveKey(fromProperties, toProperties, key, EditTarget.Schema);
        _editor.MoveRequired(JsonPointer.Parent(fromProperties), toObjectSchemaPointer, key);
        for (int index = 0; index < fromContainers.Count; index++)
        {
            _editor.MoveKey(fromContainers[index], toContainers[index], key, EditTarget.Data);
        }

        if (edge == DropEdge.Into)
            return;

        string targetKey = JsonPointer.LastSegment(toPointer);
        _editor.SlotKey(toProperties, key, targetKey, edge, EditTarget.Schema);
        foreach (string container in toContainers)
        {
            _editor.SlotKey(container, key, targetKey, edge, EditTarget.Data);
        }
    }
}
