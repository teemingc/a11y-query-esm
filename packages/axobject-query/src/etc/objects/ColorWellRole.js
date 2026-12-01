/** @type {import('../../types.js').AXObjectModelDefinition} */
const ColorWellRole = {
  relatedConcepts: [
    {
      module: 'HTML',
      concept: {
        name: 'input',
        attributes: [
          {
            name: 'type',
            value: 'color',
          },
        ],
      },
    },
  ],
  type: 'widget',
};

export default ColorWellRole;
